import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BellRing,
  CalendarHeart,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Image as ImageIcon,
  Loader2,
  Pencil,
  Search,
  Send,
  Settings,
  Paperclip,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { useUiStore } from '@/stores/useUiStore';
import { ktnApi, resolveMediaUrl } from '@/services/api/ktnApiClient';
import {
  ADMIN_CLASS_TRACKS,
  getClassTrackLabel,
  type AdminClassTrackId,
} from '@/features/admin/components/classTrackFilter';
import { normalizeVietnameseText } from '@/lib/utils';
import {
  buildDefaultParentMeetingSettingsClient,
  downloadParentMeetingsCsv,
  downloadParentMeetingsXlsx,
  formatMilestonesInput,
  formatVnDateDisplay,
  formatVnDateTimeDisplay,
  getParentMeetingDetailedStatusMeta,
  getParentMeetingStatusMeta,
  PARENT_MEETING_RULE_ORDER,
  parseMilestonesInput,
  renderParentMeetingPreview,
  type ParentMeetingClassSummary,
  type ParentMeetingDraftInput,
  type ParentMeetingEvent,
  type ParentMeetingOverviewResponse,
  type ParentMeetingRuleKey,
  type ParentMeetingSettings,
} from './parentMeetingUtils';
import { ParentMeetingMilestonesInput } from './ParentMeetingMilestonesInput';
import {
  ParentMeetingProofModal,
  type ParentMeetingProofTarget,
} from './ParentMeetingProofModal';

export interface AdminParentMeetingsPanelProps {
  overview: ParentMeetingOverviewResponse | undefined;
  isLoading?: boolean;
  initialTab?: 'report' | 'review' | 'settings';
  initialClassCode?: string | null;
}

type ReviewRowDraft = ParentMeetingDraftInput & {
  milestonesText: string;
  sendNowForCurrentMilestone: boolean;
  selected: boolean;
};

function buildRuleMilestonesTextMap(
  settings: ParentMeetingSettings
): Record<ParentMeetingRuleKey, string> {
  const out = {} as Record<ParentMeetingRuleKey, string>;
  for (const key of PARENT_MEETING_RULE_ORDER) {
    out[key] = formatMilestonesInput(settings.rules[key]?.milestones || []);
  }
  return out;
}

export const AdminParentMeetingsPanel: React.FC<AdminParentMeetingsPanelProps> = ({
  overview,
  isLoading = false,
  initialTab = 'report',
  initialClassCode = null,
}) => {
  const { tr, lang } = useI18n();
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);

  const [activeSubTab, setActiveSubTab] = useState<'report' | 'review' | 'settings'>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [trackFilter, setTrackFilter] = useState<AdminClassTrackId>('ALL');
  const [teacherFilter, setTeacherFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const [selectedClassCode, setSelectedClassCode] = useState<string | null>(
    initialClassCode ? initialClassCode.trim().toUpperCase() : null
  );
  const [editingClassConfig, setEditingClassConfig] = useState<ParentMeetingDraftInput | null>(null);
  const [proofModalState, setProofModalState] = useState<{
    target: ParentMeetingProofTarget;
    mode: 'complete' | 'edit';
  } | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const [reviewDrafts, setReviewDrafts] = useState<Record<string, ReviewRowDraft>>({});
  const [settingsDraft, setSettingsDraft] = useState<ParentMeetingSettings>(() =>
    overview?.settings || buildDefaultParentMeetingSettingsClient()
  );
  const [ruleMilestonesText, setRuleMilestonesText] = useState<
    Record<ParentMeetingRuleKey, string>
  >(() =>
    buildRuleMilestonesTextMap(
      overview?.settings || buildDefaultParentMeetingSettingsClient()
    )
  );

  useEffect(() => {
    if (initialTab) setActiveSubTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (initialClassCode) {
      setSelectedClassCode(initialClassCode.trim().toUpperCase());
      setActiveSubTab('report');
    }
  }, [initialClassCode]);

  useEffect(() => {
    if (overview?.settings) {
      setSettingsDraft(overview.settings);
      setRuleMilestonesText(buildRuleMilestonesTextMap(overview.settings));
    }
  }, [overview?.settings]);

  const classesList = useMemo(() => overview?.classes || [], [overview?.classes]);

  const pendingClasses = useMemo(
    () => classesList.filter((c) => c.isPendingReview),
    [classesList]
  );

  const teacherOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of classesList) {
      const em = String(c.teacherEmail || '').trim().toLowerCase();
      const name = String(c.teacherName || '').trim();
      if (em && name && name !== 'Chưa phân công') {
        map.set(em, name);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], 'vi'));
  }, [classesList]);

  const filteredReportClasses = useMemo(() => {
    const normQ = normalizeVietnameseText(searchQuery);
    const rankAdminPriority = (cls: ParentMeetingClassSummary): number => {
      if (cls.statusKey === 'overdue') return 0;
      if (cls.hasFollowUpNeed) return 1;
      if (cls.statusKey === 'due' && cls.isMeetingToday) return 2;
      if (cls.statusKey === 'due' && cls.scheduledDate) return 3;
      if (cls.statusKey === 'due') return 4;
      if (cls.statusKey === 'pending_review') return 5;
      if (cls.statusKey === 'upcoming') return 6;
      if (cls.statusKey === 'completed_all') return 7;
      return 8;
    };
    return classesList
      .filter((cls) => {
        if (trackFilter !== 'ALL' && cls.trackId !== trackFilter) return false;
        if (
          teacherFilter !== 'ALL' &&
          String(cls.teacherEmail || '').trim().toLowerCase() !== teacherFilter
        ) {
          return false;
        }
        if (statusFilter === 'DUE_OR_OVERDUE') {
          if (cls.statusKey !== 'due' && cls.statusKey !== 'overdue') return false;
        } else if (statusFilter === 'HAS_FOLLOWUP') {
          if (!cls.hasFollowUpNeed) return false;
        } else if (statusFilter !== 'ALL' && cls.statusKey !== statusFilter) {
          return false;
        }
        if (!normQ) return true;
        const hay = normalizeVietnameseText(
          `${cls.classCode} ${cls.className} ${cls.teacherName || ''} ${getClassTrackLabel(cls.trackId, 'vi')}`
        );
        return hay.includes(normQ);
      })
      .sort(
        (a, b) =>
          rankAdminPriority(a) - rankAdminPriority(b) ||
          a.classCode.localeCompare(b.classCode, 'vi')
      );
  }, [classesList, trackFilter, teacherFilter, statusFilter, searchQuery]);

  const selectedClass = useMemo(
    () =>
      selectedClassCode
        ? classesList.find((c) => c.classCode === selectedClassCode) || null
        : null,
    [classesList, selectedClassCode]
  );

  useEffect(() => {
    if (selectedClass) {
      setEditingClassConfig({
        enabled: selectedClass.config.enabled,
        milestones: [...selectedClass.config.milestones],
        repeatEvery: selectedClass.config.repeatEvery,
        repeatOffset: selectedClass.config.repeatOffset,
        ruleKey: selectedClass.config.ruleKey,
      });
    } else {
      setEditingClassConfig(null);
    }
  }, [selectedClass?.classCode, selectedClass?.config]);

  const getReviewDraft = (cls: ParentMeetingClassSummary): ReviewRowDraft => {
    return (
      reviewDrafts[cls.classCode] || {
        enabled: cls.config.enabled,
        milestones: [...cls.config.milestones],
        milestonesText: formatMilestonesInput(cls.config.milestones),
        repeatEvery: cls.config.repeatEvery,
        repeatOffset: cls.config.repeatOffset,
        ruleKey: cls.config.ruleKey,
        sendNowForCurrentMilestone: false,
        selected: true,
      }
    );
  };

  const updateReviewDraft = (classCode: string, cls: ParentMeetingClassSummary, patch: Partial<ReviewRowDraft>) => {
    setReviewDrafts((prev) => ({
      ...prev,
      [classCode]: {
        ...getReviewDraft(cls),
        ...patch,
      },
    }));
  };

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['parent-meetings-overview'] });
    queryClient.invalidateQueries({ queryKey: ['parent-meetings-my-classes'] });
    queryClient.invalidateQueries({ queryKey: ['parent-meetings-class'] });
  };

  const saveSettingsMutation = useMutation({
    mutationFn: (payload: ParentMeetingSettings) => ktnApi.saveParentMeetingSettings(payload),
    onSuccess: () => {
      invalidateAll();
      addToast({
        title: tr('Đã lưu cài đặt mặc định họp phụ huynh', 'Saved default parent meeting settings'),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Không thể lưu cài đặt', 'Failed to save settings'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const saveClassConfigMutation = useMutation({
    mutationFn: (vars: {
      classCode: string;
      draft: ParentMeetingDraftInput;
      reviewStatus?: 'pending' | 'approved';
    }) =>
      ktnApi.saveParentMeetingClassConfig(vars.classCode, {
        enabled: vars.draft.enabled,
        milestones: vars.draft.milestones,
        repeatEvery: vars.draft.repeatEvery,
        repeatOffset: vars.draft.repeatOffset,
        reviewStatus: vars.reviewStatus || 'approved',
      }),
    onSuccess: (_res, vars) => {
      invalidateAll();
      addToast({
        title: tr(`Đã cập nhật lịch họp lớp ${vars.classCode}`, `Updated ${vars.classCode}`),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({ title: tr('Lỗi lưu cấu hình', 'Error'), description: err.message, variant: 'error' });
    },
  });

  const approveBulkMutation = useMutation({
    mutationFn: (
      items: Array<{
        classCode: string;
        enabled: boolean;
        milestones: number[];
        repeatEvery: number | null;
        repeatOffset: number | null;
        sendNowForCurrentMilestone: boolean;
      }>
    ) => ktnApi.approveParentMeetingsBulk({ items }),
    onSuccess: (res) => {
      invalidateAll();
      addToast({
        title: tr(
          `Đã duyệt ${res.approvedCount} lớp`,
          `Approved ${res.approvedCount} classes`
        ),
        description: tr(
          'Các mốc buổi đã qua được tự bỏ qua an toàn; hệ thống bắt đầu theo dõi các mốc kế tiếp.',
          'Past milestones were safely skipped.'
        ),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({ title: tr('Lỗi duyệt danh sách', 'Approval failed'), description: err.message, variant: 'error' });
    },
  });

  const completeMutation = useMutation({
    mutationFn: (vars: {
      classCode: string;
      milestoneSession: number;
      heldDate: string;
      proofImageUrl: string;
      recordingUrl: string;
      note: string;
      requireStructuredMinutes?: boolean;
      minutesData?: Record<string, unknown>;
      mode: 'complete' | 'edit';
    }) =>
      ktnApi.completeParentMeeting(vars.classCode, {
        milestoneSession: vars.milestoneSession,
        heldDate: vars.heldDate,
        proofImageUrl: vars.proofImageUrl,
        recordingUrl: vars.recordingUrl,
        note: vars.note,
        requireStructuredMinutes: vars.requireStructuredMinutes,
        minutesData: vars.minutesData,
        mode: vars.mode,
      }),
    onSuccess: (_res, vars) => {
      invalidateAll();
      addToast({
        title: tr(
          `Đã lưu biên bản họp lớp ${vars.classCode} (Buổi ${vars.milestoneSession})`,
          `Saved meeting minutes for ${vars.classCode}`
        ),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({
        title: tr('Lỗi lưu biên bản họp', 'Failed to save meeting minutes'),
        description: err.message,
        variant: 'error',
      });
    },
  });

  const nudgeMutation = useMutation({
    mutationFn: (vars: { classCode: string; milestoneSession: number }) =>
      ktnApi.nudgeParentMeetingTeacher(vars.classCode, {
        milestoneSession: vars.milestoneSession,
      }),
    onSuccess: (_res, vars) => {
      invalidateAll();
      addToast({
        title: tr(
          `Đã gửi nhắc riêng tới giáo viên lớp ${vars.classCode}`,
          `Sent reminder to teacher of ${vars.classCode}`
        ),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({ title: tr('Không thể nhắc cô', 'Unable to remind teacher'), description: err.message, variant: 'error' });
    },
  });

  const sendNowMutation = useMutation({
    mutationFn: (vars: { classCode: string; milestoneSession: number }) =>
      ktnApi.sendParentMeetingReminderNow(vars.classCode, {
        milestoneSession: vars.milestoneSession,
      }),
    onSuccess: (_res, vars) => {
      invalidateAll();
      addToast({
        title: tr(
          `Đã gửi thông báo họp phụ huynh vào nhóm lớp ${vars.classCode}`,
          `Sent parent meeting alert to ${vars.classCode}`
        ),
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      addToast({ title: tr('Không thể gửi ngay', 'Send failed'), description: err.message, variant: 'error' });
    },
  });

  const counts = overview?.counts || {
    totalClasses: classesList.length,
    pendingReview: pendingClasses.length,
    due: 0,
    overdue: 0,
    completedAll: 0,
    upcoming: 0,
    disabled: 0,
    noMilestones: 0,
  };

  if (isLoading && !overview) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-stone-200 bg-white py-12">
        <Loader2 className="h-6 w-6 animate-spin text-red-800" />
      </div>
    );
  }

  return (
    <div data-testid="admin-parent-meetings-panel" className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-stone-200 bg-white p-3">
          <p className="text-[11px] font-semibold text-stone-500">{tr('Tổng lớp đang học', 'Active classes')}</p>
          <p className="mt-1 font-display text-lg font-extrabold text-stone-900">{counts.totalClasses}</p>
        </div>
        <button
          type="button"
          onClick={() => setActiveSubTab('review')}
          className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-left transition-colors hover:bg-amber-100/70"
        >
          <p className="text-[11px] font-semibold text-amber-900">{tr('Chờ duyệt tay', 'Pending review')}</p>
          <p className="mt-1 font-display text-lg font-extrabold text-amber-950">{counts.pendingReview}</p>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveSubTab('report');
            setStatusFilter('DUE_OR_OVERDUE');
          }}
          className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-left transition-colors hover:bg-rose-100/70"
        >
          <p className="text-[11px] font-semibold text-rose-900">{tr('Đến hạn / Quá hạn', 'Due / Overdue')}</p>
          <p className="mt-1 font-display text-lg font-extrabold text-rose-950">
            {counts.due + counts.overdue}
          </p>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveSubTab('report');
            setStatusFilter('completed_all');
          }}
          className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-left transition-colors hover:bg-emerald-100/70"
        >
          <p className="text-[11px] font-semibold text-emerald-900">{tr('Đã họp đủ', 'Completed all')}</p>
          <p className="mt-1 font-display text-lg font-extrabold text-emerald-950">{counts.completedAll}</p>
        </button>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-white p-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="pm-tab-report"
            onClick={() => setActiveSubTab('report')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
              activeSubTab === 'report'
                ? 'bg-red-800 text-white shadow-2xs'
                : 'text-stone-700 hover:bg-stone-100'
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>{tr('Báo cáo từng lớp', 'Class report')}</span>
          </button>

          <button
            type="button"
            data-testid="pm-tab-review"
            onClick={() => setActiveSubTab('review')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
              activeSubTab === 'review'
                ? 'bg-red-800 text-white shadow-2xs'
                : 'text-stone-700 hover:bg-stone-100'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{tr('Duyệt lớp hiện tại', 'Review classes')}</span>
            {pendingClasses.length > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                  activeSubTab === 'review'
                    ? 'bg-red-950 text-amber-200'
                    : 'bg-amber-100 text-amber-950'
                }`}
              >
                {pendingClasses.length}
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="pm-tab-settings"
            onClick={() => setActiveSubTab('settings')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
              activeSubTab === 'settings'
                ? 'bg-red-800 text-white shadow-2xs'
                : 'text-stone-700 hover:bg-stone-100'
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
            <span>{tr('Cài đặt mặc định', 'Default rules')}</span>
          </button>
        </div>

        {activeSubTab === 'report' && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="pm-export-xlsx-btn"
              disabled={filteredReportClasses.length === 0}
              onClick={() => {
                const res = downloadParentMeetingsXlsx(filteredReportClasses, {
                  resolveUrl: resolveMediaUrl,
                });
                addToast({
                  title: tr(`Đã tải Excel (${res.rowCount} lớp)`, `Downloaded Excel`),
                  description: res.filename,
                  variant: 'success',
                });
              }}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{tr('Tải Excel', 'Export Excel')}</span>
            </button>
            <button
              type="button"
              data-testid="pm-export-csv-btn"
              disabled={filteredReportClasses.length === 0}
              onClick={() => {
                const res = downloadParentMeetingsCsv(filteredReportClasses, {
                  resolveUrl: resolveMediaUrl,
                });
                addToast({
                  title: tr('Đã tải file CSV', 'Downloaded CSV'),
                  description: res.filename,
                  variant: 'success',
                });
              }}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>CSV</span>
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: BÁO CÁO & THEO DÕI TỪNG LỚP */}
      {activeSubTab === 'report' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-stone-200 bg-white p-3">
            <div className="relative min-w-0 flex-1 basis-[180px]">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-400" />
              <input
                type="search"
                data-testid="pm-report-search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={tr('Tìm mã lớp, tên lớp, giáo viên...', 'Search class or teacher...')}
                className="min-h-[36px] w-full rounded-xl border border-stone-300 bg-stone-50 py-1.5 pl-8 pr-3 text-xs font-semibold text-stone-900 focus:border-red-800 focus:bg-white focus:outline-none"
              />
            </div>

            <select
              value={trackFilter}
              onChange={(e) => setTrackFilter(e.target.value as AdminClassTrackId)}
              className="min-h-[36px] rounded-xl border border-stone-300 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-800"
            >
              {ADMIN_CLASS_TRACKS.map((t) => (
                <option key={t.id} value={t.id}>
                  {lang === 'en' ? t.labelEn : t.labelVi}
                </option>
              ))}
            </select>

            <select
              value={teacherFilter}
              onChange={(e) => setTeacherFilter(e.target.value)}
              className="min-h-[36px] rounded-xl border border-stone-300 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-800"
            >
              <option value="ALL">{tr('Mọi giáo viên', 'All teachers')}</option>
              {teacherOptions.map(([em, name]) => (
                <option key={em} value={em}>
                  {name}
                </option>
              ))}
            </select>

            <select
              data-testid="pm-report-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-[36px] rounded-xl border border-stone-300 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-800"
            >
              <option value="ALL">{tr('Tất cả tình trạng', 'All statuses')}</option>
              <option value="DUE_OR_OVERDUE">{tr('Đến hạn / Quá hạn', 'Due / Overdue')}</option>
              <option value="overdue">{tr('Quá hạn nộp biên bản', 'Overdue minutes')}</option>
              <option value="HAS_FOLLOWUP">{tr('Có ý kiến PH cần hỗ trợ', 'Has parent feedback')}</option>
              <option value="pending_review">{tr('Chờ duyệt tay', 'Pending review')}</option>
              <option value="upcoming">{tr('Chưa đến hạn', 'Upcoming')}</option>
              <option value="completed_all">{tr('Đã nộp đủ biên bản', 'Completed all')}</option>
              <option value="disabled">{tr('Đang tắt', 'Paused')}</option>
            </select>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
            <table className="min-w-[820px] w-full text-left text-xs">
              <thead className="border-b border-stone-200 bg-stone-50 text-[11px] font-bold uppercase tracking-wide text-stone-600">
                <tr>
                  <th className="px-3 py-2.5">{tr('Lớp học', 'Class')}</th>
                  <th className="px-3 py-2.5">{tr('Giáo viên', 'Teacher')}</th>
                  <th className="px-3 py-2.5">{tr('Tiến độ', 'Progress')}</th>
                  <th className="px-3 py-2.5">{tr('Mốc họp PH', 'Milestones')}</th>
                  <th className="px-3 py-2.5">{tr('Tình trạng', 'Status')}</th>
                  <th className="px-3 py-2.5">{tr('Biên bản gần nhất', 'Latest minutes')}</th>
                  <th className="px-3 py-2.5 text-right">{tr('Thao tác', 'Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredReportClasses.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-stone-500">
                      {tr('Không có lớp nào khớp bộ lọc hiện tại.', 'No classes match this filter.')}
                    </td>
                  </tr>
                ) : (
                  filteredReportClasses.map((cls) => {
                    const meta = getParentMeetingDetailedStatusMeta(cls, lang);
                    const milestonesText = cls.config.enabled
                      ? formatMilestonesInput(cls.config.milestones) ||
                        (cls.config.repeatEvery ? `Lặp ${cls.config.repeatEvery}b` : '—')
                      : tr('Đang tắt', 'Off');
                    return (
                      <tr
                        key={cls.classCode}
                        data-testid={`pm-report-row-${cls.classCode}`}
                        className={`hover:bg-stone-50/70 ${meta.rowBorderClass}`}
                      >
                        <td className="px-3 py-2.5">
                          <div className="font-bold text-stone-900">{cls.classCode}</div>
                          <div className="max-w-[200px] truncate text-[11px] text-stone-500">
                            {cls.className}
                          </div>
                          <span className="mt-0.5 inline-block rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-stone-700">
                            {getClassTrackLabel(cls.trackId, lang)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-stone-700">
                          <div className="font-semibold">{cls.teacherName || 'Chưa phân công'}</div>
                          <div className="text-[11px] text-stone-400">
                            {cls.studentCount ?? 0} {tr('HV', 'stu')}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-stone-800">
                          {cls.totalLessons
                            ? `${cls.currentLesson}/${cls.totalLessons}`
                            : cls.currentLesson}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-stone-800">{milestonesText}</div>
                          {cls.config.repeatEvery && cls.config.enabled && (
                            <div className="text-[10px] text-stone-500">
                              +{tr(`lặp ${cls.config.repeatEvery}b`, `repeat ${cls.config.repeatEvery}`)}
                            </div>
                          )}
                          <div className="text-[10px] text-stone-500">
                            {tr('Đã họp:', 'Done:')} {cls.completedCount}/{cls.totalPlannedMilestones}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                          {cls.activeDueEvent && (
                            <div className="mt-0.5 text-[10px] font-semibold text-orange-800">
                              {tr(`Mốc Buổi ${cls.activeDueEvent.milestoneSession}`, `S${cls.activeDueEvent.milestoneSession}`)}
                              {cls.scheduledDate ? ` · ${formatVnDateDisplay(cls.scheduledDate)}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          {cls.lastHeldDate ? (
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-1 font-semibold text-emerald-800">
                                <span>{formatVnDateDisplay(cls.lastHeldDate)}</span>
                                {cls.lastMinutesData && cls.lastMinutesData.totalStudents > 0 && (
                                  <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                                    {cls.lastMinutesData.attendedCount}/{cls.lastMinutesData.totalStudents} PH
                                  </span>
                                )}
                              </div>
                              {cls.hasFollowUpNeed && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-800 border border-rose-200">
                                  <AlertTriangle className="h-2.5 w-2.5" />
                                  {tr('Có kiến nghị PH', 'Follow-up')}
                                </span>
                              )}
                              {cls.lastProofImageUrl && (
                                <button
                                  type="button"
                                  onClick={() => setLightboxUrl(resolveMediaUrl(cls.lastProofImageUrl))}
                                  className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-0.5 text-[10px] font-bold text-stone-700 hover:bg-stone-100"
                                >
                                  <ImageIcon className="h-3 w-3 text-red-800" />
                                  <span>{tr('Xem ảnh', 'Photo')}</span>
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-stone-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {cls.activeDueEvent && (
                              <button
                                type="button"
                                disabled={nudgeMutation.isPending}
                                onClick={() =>
                                  nudgeMutation.mutate({
                                    classCode: cls.classCode,
                                    milestoneSession: cls.activeDueEvent!.milestoneSession,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                              >
                                <BellRing className="h-3 w-3" />
                                <span>{tr('Nhắc cô', 'Nudge')}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              data-testid={`pm-open-detail-${cls.classCode}`}
                              onClick={() => setSelectedClassCode(cls.classCode)}
                              className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-800 hover:bg-stone-100"
                            >
                              <SlidersHorizontal className="h-3 w-3" />
                              <span>{tr('Chi tiết', 'Details')}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: DUYỆT LỚP HIỆN TẠI */}
      {activeSubTab === 'review' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 p-3 text-xs">
            <div className="space-y-0.5">
              <p className="font-extrabold text-amber-950">
                {tr(
                  'Duyệt tay trước khi bật nhắc tự động cho các lớp đang chạy',
                  'Manual review required before auto-reminders run for active classes'
                )}
              </p>
              <p className="text-[11px] text-amber-900">
                {tr(
                  'Hệ thống đã điền sẵn gợi ý theo nhóm lớp. Các mốc đã qua sẽ tự bỏ qua an toàn khi bạn bấm Duyệt.',
                  'Suggested defaults are prefilled. Past milestones are safely skipped upon approval.'
                )}
              </p>
            </div>
            {pendingClasses.length > 0 && (
              <button
                type="button"
                data-testid="pm-approve-selected-btn"
                disabled={approveBulkMutation.isPending}
                onClick={() => {
                  const items = pendingClasses
                    .map((cls) => ({ cls, d: getReviewDraft(cls) }))
                    .filter(({ d }) => d.selected)
                    .map(({ cls, d }) => ({
                      classCode: cls.classCode,
                      enabled: d.enabled,
                      milestones: d.milestones,
                      repeatEvery: d.repeatEvery,
                      repeatOffset: d.repeatOffset,
                      sendNowForCurrentMilestone: d.sendNowForCurrentMilestone,
                    }));
                  if (items.length === 0) {
                    addToast({
                      title: tr('Chưa chọn lớp nào để duyệt', 'No classes selected'),
                      variant: 'warning',
                    });
                    return;
                  }
                  approveBulkMutation.mutate(items);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-red-800 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-60"
              >
                {approveBulkMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                <span>{tr('Duyệt các lớp đã chọn', 'Approve selected')}</span>
              </button>
            )}
          </div>

          {pendingClasses.length === 0 ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-6 text-center text-xs font-semibold text-emerald-900">
              {tr(
                'Tất cả các lớp đang học đã được duyệt cấu hình họp phụ huynh.',
                'All active classes have been reviewed.'
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {pendingClasses.map((cls) => {
                const draft = getReviewDraft(cls);
                return (
                  <div
                    key={cls.classCode}
                    data-testid={`pm-review-card-${cls.classCode}`}
                    className={`rounded-2xl border bg-white p-3.5 text-xs shadow-2xs ${
                      cls.isExactMilestoneNow
                        ? 'border-amber-400 bg-amber-50/30'
                        : 'border-stone-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={draft.selected}
                          onChange={(e) =>
                            updateReviewDraft(cls.classCode, cls, { selected: e.target.checked })
                          }
                          className="mt-1 h-4 w-4 rounded border-stone-300 text-red-800 focus:ring-red-700"
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-display text-sm font-extrabold text-stone-900">
                              {cls.classCode}
                            </span>
                            <span className="text-stone-600">{cls.className}</span>
                            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-700">
                              {getClassTrackLabel(cls.trackId, lang)}
                            </span>
                            <span className="rounded-full bg-stone-900 px-2 py-0.5 text-[10px] font-bold text-white">
                              {tr(
                                `Buổi ${cls.currentLesson}${cls.totalLessons ? `/${cls.totalLessons}` : ''}`,
                                `S${cls.currentLesson}${cls.totalLessons ? `/${cls.totalLessons}` : ''}`
                              )}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-stone-500">
                            <span>
                              {tr('GV:', 'Teacher:')} {cls.teacherName || 'Chưa phân công'}
                            </span>
                            {cls.totalLessonsMismatch && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 font-bold text-amber-900">
                                <AlertTriangle className="h-3 w-3" />
                                {tr(
                                  `Tổng buổi (${cls.totalLessons}) khác mẫu (${cls.expectedTotalLessons})`,
                                  `Total (${cls.totalLessons}) differs from template (${cls.expectedTotalLessons})`
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        data-testid={`pm-approve-one-${cls.classCode}`}
                        disabled={approveBulkMutation.isPending}
                        onClick={() =>
                          approveBulkMutation.mutate([
                            {
                              classCode: cls.classCode,
                              enabled: draft.enabled,
                              milestones: draft.milestones,
                              repeatEvery: draft.repeatEvery,
                              repeatOffset: draft.repeatOffset,
                              sendNowForCurrentMilestone: draft.sendNowForCurrentMilestone,
                            },
                          ])
                        }
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-red-800 bg-white px-3 py-1.5 text-xs font-bold text-red-900 hover:bg-red-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>{tr('Duyệt lớp này', 'Approve')}</span>
                      </button>
                    </div>

                    <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-center">
                      <div className="sm:col-span-3">
                        <label className="inline-flex cursor-pointer items-center gap-2 font-bold text-stone-800">
                          <input
                            type="checkbox"
                            checked={draft.enabled}
                            onChange={(e) =>
                              updateReviewDraft(cls.classCode, cls, { enabled: e.target.checked })
                            }
                            className="h-4 w-4 rounded border-stone-300 text-red-800 focus:ring-red-700"
                          />
                          <span>{draft.enabled ? tr('Bật nhắc tự động', 'Enabled') : tr('Để tắt', 'Off')}</span>
                        </label>
                      </div>

                      <div className="sm:col-span-5">
                        <label className="mb-0.5 block text-[11px] font-semibold text-stone-600">
                          {tr('Các buổi họp PH', 'Milestones')}
                        </label>
                        <input
                          type="text"
                          disabled={!draft.enabled}
                          value={draft.milestonesText}
                          onChange={(e) => {
                            const raw = e.target.value;
                            updateReviewDraft(cls.classCode, cls, {
                              milestonesText: raw,
                              milestones: parseMilestonesInput(raw),
                            });
                          }}
                          placeholder="13, 23"
                          className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs font-semibold text-stone-900 disabled:bg-stone-100"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        {cls.isExactMilestoneNow && draft.enabled && (
                          <label
                            data-testid={`pm-exact-sendnow-${cls.classCode}`}
                            className="inline-flex cursor-pointer items-start gap-2 rounded-xl border border-amber-300 bg-amber-100/70 p-2 text-[11px] font-bold text-amber-950"
                          >
                            <input
                              type="checkbox"
                              checked={draft.sendNowForCurrentMilestone}
                              onChange={(e) =>
                                updateReviewDraft(cls.classCode, cls, {
                                  sendNowForCurrentMilestone: e.target.checked,
                                })
                              }
                              className="mt-0.5 h-3.5 w-3.5 rounded border-amber-500 text-red-800"
                            />
                            <span>
                              {tr(
                                `Đang đứng đúng Buổi ${cls.exactMilestoneSession} — tick nếu muốn gửi nhắc ngay`,
                                `Currently at S${cls.exactMilestoneSession} — tick to send now`
                              )}
                            </span>
                          </label>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: CÀI ĐẶT MẶC ĐỊNH */}
      {activeSubTab === 'settings' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <h4 className="font-display text-sm font-extrabold text-stone-900">
              {tr('1. Quy tắc mốc buổi mặc định theo nhóm lớp', '1. Default milestones by class group')}
            </h4>
            <p className="mt-0.5 text-xs text-stone-500">
              {tr(
                'Khi tạo lớp mới hoặc gợi ý duyệt lớp, hệ thống sẽ tự điền theo bảng này.',
                'Used to prefill new classes and pending review suggestions.'
              )}
            </p>

            <div className="mt-3 space-y-2">
              {PARENT_MEETING_RULE_ORDER.map((ruleKey: ParentMeetingRuleKey) => {
                const rule = settingsDraft.rules[ruleKey];
                return (
                  <div
                    key={ruleKey}
                    className="grid grid-cols-1 gap-2 rounded-xl border border-stone-200 bg-stone-50/50 p-2.5 text-xs sm:grid-cols-12 sm:items-center"
                  >
                    <div className="flex items-center gap-2 sm:col-span-4">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            rules: {
                              ...prev.rules,
                              [ruleKey]: { ...rule, enabled: e.target.checked },
                            },
                          }))
                        }
                        className="h-4 w-4 rounded border-stone-300 text-red-800"
                      />
                      <span className="font-bold text-stone-900">{rule.label}</span>
                    </div>

                    <div className="sm:col-span-4">
                      <input
                        type="text"
                        disabled={!rule.enabled}
                        value={ruleMilestonesText[ruleKey] ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setRuleMilestonesText((prev) => ({
                            ...prev,
                            [ruleKey]: raw,
                          }));
                          setSettingsDraft((prev) => ({
                            ...prev,
                            rules: {
                              ...prev.rules,
                              [ruleKey]: {
                                ...prev.rules[ruleKey],
                                milestones: parseMilestonesInput(raw),
                              },
                            },
                          }));
                        }}
                        placeholder={tr('VD: 13, 23', 'e.g. 13, 23')}
                        className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold disabled:bg-stone-100"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 sm:col-span-4">
                      <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-700">
                        <input
                          type="checkbox"
                          disabled={!rule.enabled}
                          checked={Boolean(rule.repeatEvery && rule.repeatEvery >= 1)}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              rules: {
                                ...prev.rules,
                                [ruleKey]: {
                                  ...rule,
                                  repeatEvery: e.target.checked ? rule.repeatEvery || 8 : null,
                                  repeatOffset: e.target.checked ? rule.repeatOffset || 7 : null,
                                },
                              },
                            }))
                          }
                          className="h-3.5 w-3.5 rounded border-stone-300 text-red-800"
                        />
                        <span>{tr('Lặp mỗi', 'Repeat every')}</span>
                      </label>
                      {Boolean(rule.repeatEvery && rule.repeatEvery >= 1) && (
                        <>
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={rule.repeatEvery ?? 8}
                            onChange={(e) =>
                              setSettingsDraft((prev) => ({
                                ...prev,
                                rules: {
                                  ...prev.rules,
                                  [ruleKey]: {
                                    ...rule,
                                    repeatEvery: Math.max(1, Number(e.target.value) || 8),
                                  },
                                },
                              }))
                            }
                            className="w-12 rounded-md border border-stone-300 bg-white px-1 py-0.5 text-center font-bold"
                          />
                          <span className="text-[11px] text-stone-600">{tr('b từ b', 'from')}</span>
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={rule.repeatOffset ?? 7}
                            onChange={(e) =>
                              setSettingsDraft((prev) => ({
                                ...prev,
                                rules: {
                                  ...prev.rules,
                                  [ruleKey]: {
                                    ...rule,
                                    repeatOffset: Math.max(1, Number(e.target.value) || 7),
                                  },
                                },
                              }))
                            }
                            className="w-12 rounded-md border border-stone-300 bg-white px-1 py-0.5 text-center font-bold"
                          />
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3 text-xs">
            <h4 className="font-display text-sm font-extrabold text-stone-900">
              {tr('2. Giờ gửi thông báo & khung giờ yên tĩnh', '2. Delivery time & quiet hours')}
            </h4>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block font-bold text-stone-700">
                  {tr('Giờ gửi buổi sáng', 'Morning send time')}
                </label>
                <input
                  type="time"
                  value={settingsDraft.sendTime}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({ ...prev, sendTime: e.target.value || '08:00' }))
                  }
                  className="w-full rounded-xl border border-stone-300 px-2.5 py-1.5 font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-stone-700">
                  {tr('Yên tĩnh từ (tối)', 'Quiet start')}
                </label>
                <input
                  type="time"
                  value={settingsDraft.quietStart}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({ ...prev, quietStart: e.target.value || '21:00' }))
                  }
                  className="w-full rounded-xl border border-stone-300 px-2.5 py-1.5 font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-stone-700">
                  {tr('Đến sáng lúc', 'Quiet end')}
                </label>
                <input
                  type="time"
                  value={settingsDraft.quietEnd}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({ ...prev, quietEnd: e.target.value || '08:00' }))
                  }
                  className="w-full rounded-xl border border-stone-300 px-2.5 py-1.5 font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-stone-700">
                  {tr('Báo quá hạn sau (ngày)', 'Overdue after (days)')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={settingsDraft.overdueDays}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      overdueDays: Math.max(1, Math.min(30, Number(e.target.value) || 3)),
                    }))
                  }
                  className="w-full rounded-xl border border-stone-300 px-2.5 py-1.5 font-bold"
                />
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-stone-800">
              <input
                type="checkbox"
                checked={settingsDraft.morningReminderEnabled}
                onChange={(e) =>
                  setSettingsDraft((prev) => ({
                    ...prev,
                    morningReminderEnabled: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-stone-300 text-red-800"
              />
              <span>
                {tr(
                  'Bật nhắc lại nhẹ vào buổi sáng ngày học buổi mốc (nếu lớp đã có lịch chính thức và chưa bấm Đã họp)',
                  'Enable morning reminder on milestone day if meeting not yet completed'
                )}
              </span>
            </label>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-display text-sm font-extrabold text-stone-900">
                {tr('3. Mẫu nội dung thông báo', '3. Message templates')}
              </h4>
              <div className="flex flex-wrap items-center gap-1 text-[10px] font-bold text-stone-600">
                {['{ten_lop}', '{ma_lop}', '{buoi}', '{tong_buoi}', '{giao_vien}'].map((tok) => (
                  <span key={tok} className="rounded-md bg-stone-100 px-1.5 py-0.5 font-mono">
                    {tok}
                  </span>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block font-bold text-stone-700">
                {tr('Mẫu gửi vào nhóm chat lớp (lần 1)', 'Class chat template (first notice)')}
              </label>
              <textarea
                rows={4}
                data-testid="pm-settings-group-template"
                value={settingsDraft.groupTemplate}
                onChange={(e) =>
                  setSettingsDraft((prev) => ({ ...prev, groupTemplate: e.target.value }))
                }
                className="w-full rounded-xl border border-stone-300 p-2.5 text-xs text-stone-900"
              />
              <div className="mt-1.5 rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-[11px] whitespace-pre-line text-stone-700">
                <span className="font-bold text-stone-500">{tr('Xem trước:', 'Preview:')}{' '}</span>
                {renderParentMeetingPreview(settingsDraft.groupTemplate, {
                  classCode: 'LO2-01',
                  className: 'Lớp Lộ 2 — Ca tối T3 & T6',
                  sessionNum: 13,
                  totalLessons: 25,
                  teacherName: 'Cô Mỹ Linh',
                })}
              </div>
            </div>

            <div>
              <label className="mb-1 block font-bold text-stone-700">
                {tr('Mẫu nhắc riêng giáo viên', 'Teacher reminder template')}
              </label>
              <textarea
                rows={2}
                data-testid="pm-settings-teacher-template"
                value={settingsDraft.teacherTemplate}
                onChange={(e) =>
                  setSettingsDraft((prev) => ({ ...prev, teacherTemplate: e.target.value }))
                }
                className="w-full rounded-xl border border-stone-300 p-2.5 text-xs text-stone-900"
              />
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                data-testid="pm-save-settings-btn"
                disabled={saveSettingsMutation.isPending}
                onClick={() => saveSettingsMutation.mutate(settingsDraft)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white hover:bg-red-900 disabled:opacity-60"
              >
                {saveSettingsMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                <span>{tr('Lưu cài đặt mặc định', 'Save settings')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DETAIL MODAL FOR SELECTED CLASS */}
      {selectedClass && editingClassConfig && (
        <div
          data-testid="pm-class-detail-modal"
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedClassCode(null);
          }}
        >
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-stone-200 bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-stone-100 bg-stone-50/70 px-4 py-3.5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CalendarHeart className="h-4 w-4 text-red-800" />
                  <h3 className="font-display text-sm font-extrabold text-stone-900 sm:text-base">
                    {selectedClass.classCode} — {selectedClass.className}
                  </h3>
                </div>
                <p className="mt-0.5 text-xs text-stone-600">
                  {tr('Giáo viên:', 'Teacher:')} {selectedClass.teacherName || 'Chưa phân công'} ·{' '}
                  {tr('Buổi', 'Session')} {selectedClass.currentLesson}
                  {selectedClass.totalLessons ? `/${selectedClass.totalLessons}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClassCode(null)}
                className="rounded-lg p-1 text-stone-400 hover:bg-stone-200/70 hover:text-stone-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-4 text-xs">
              <div className="space-y-2">
                <ParentMeetingMilestonesInput
                  classInfo={{ id: selectedClass.classCode, name: selectedClass.className }}
                  totalLessons={selectedClass.totalLessons}
                  settings={overview?.settings}
                  value={editingClassConfig}
                  onChange={setEditingClassConfig}
                  compact
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    data-testid="pm-detail-save-config-btn"
                    disabled={saveClassConfigMutation.isPending}
                    onClick={() =>
                      saveClassConfigMutation.mutate({
                        classCode: selectedClass.classCode,
                        draft: editingClassConfig,
                        reviewStatus: 'approved',
                      })
                    }
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-stone-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-stone-800 disabled:opacity-60"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>{tr('Lưu mốc & duyệt lớp', 'Save & approve')}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-stone-800">
                  {tr('Chi tiết từng mốc họp phụ huynh', 'Milestone tracking')}
                </h4>

                {(() => {
                  const bySession = new Map<number, ParentMeetingEvent>();
                  for (const ev of selectedClass.events || []) {
                    bySession.set(ev.milestoneSession, ev);
                  }
                  const allSessions = Array.from(
                    new Set([
                      ...(selectedClass.plannedMilestones || []),
                      ...(selectedClass.events || []).map((e) => e.milestoneSession),
                    ])
                  ).sort((a, b) => a - b);

                  if (allSessions.length === 0) {
                    return (
                      <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-center text-stone-500">
                        {tr('Chưa có mốc họp nào.', 'No milestones.')}
                      </div>
                    );
                  }

                  return allSessions.map((sessionNum) => {
                    const ev = bySession.get(sessionNum) || null;
                    const isCompleted = ev?.status === 'completed';
                    return (
                      <div
                        key={sessionNum}
                        className="rounded-xl border border-stone-200 bg-white p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-lg bg-stone-900 px-2 py-0.5 text-[11px] font-extrabold text-white">
                              {tr(`Buổi ${sessionNum}`, `S${sessionNum}`)}
                            </span>
                            {isCompleted ? (
                              <span className="inline-flex items-center gap-1 font-bold text-emerald-800">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {tr(
                                  `Đã gửi biên bản (${formatVnDateDisplay(ev?.heldDate)})`,
                                  `Minutes sent (${formatVnDateDisplay(ev?.heldDate)})`
                                )}
                              </span>
                            ) : ev?.status === 'skipped' ? (
                              <span className="text-stone-500">{tr('Đã bỏ qua', 'Skipped')}</span>
                            ) : ev?.status === 'due' ? (
                              <span className="font-bold text-orange-800">
                                {ev.scheduledDate
                                  ? tr(
                                      `Đã hẹn ngày ${formatVnDateDisplay(ev.scheduledDate)} — Chờ biên bản`,
                                      `Scheduled ${formatVnDateDisplay(ev.scheduledDate)}`
                                    )
                                  : tr('Đến hạn — Chờ GV chốt ngày & gửi biên bản', 'Due — Pending minutes')}
                              </span>
                            ) : (
                              <span className="text-stone-500">{tr('Chưa đến hạn', 'Upcoming')}</span>
                            )}
                            {ev?.phase1SentAt && (
                              <span className="text-[10px] text-stone-400">
                                · {tr('Nhắc lúc', 'Reminded')} {formatVnDateTimeDisplay(ev.phase1SentAt)}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {!isCompleted && (
                              <>
                                <button
                                  type="button"
                                  disabled={sendNowMutation.isPending}
                                  onClick={() =>
                                    sendNowMutation.mutate({
                                      classCode: selectedClass.classCode,
                                      milestoneSession: sessionNum,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-[11px] font-bold text-sky-900 hover:bg-sky-100"
                                >
                                  <Send className="h-3 w-3" />
                                  <span>{tr('Gửi nhắc ngay', 'Send now')}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={nudgeMutation.isPending}
                                  onClick={() =>
                                    nudgeMutation.mutate({
                                      classCode: selectedClass.classCode,
                                      milestoneSession: sessionNum,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                                >
                                  <BellRing className="h-3 w-3" />
                                  <span>{tr('Nhắc cô', 'Nudge teacher')}</span>
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              data-testid={`pm-admin-complete-btn-${sessionNum}`}
                              onClick={() =>
                                setProofModalState({
                                  mode: isCompleted ? 'edit' : 'complete',
                                  target: {
                                    classCode: selectedClass.classCode,
                                    className: selectedClass.className,
                                    milestoneSession: sessionNum,
                                    initialHeldDate: ev?.heldDate,
                                    initialProofImageUrl: ev?.proofImageUrl,
                                    initialRecordingUrl: ev?.recordingUrl,
                                    initialNote: ev?.note,
                                    initialMinutesData: ev?.minutesData || null,
                                  },
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-red-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-900"
                            >
                              {isCompleted ? (
                                <>
                                  <Pencil className="h-3 w-3" />
                                  <span>{tr('Sửa biên bản', 'Edit minutes')}</span>
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 className="h-3 w-3" />
                                  <span>{tr('Nhập biên bản', 'Enter minutes')}</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        {ev && (ev.minutesData || ev.proofImageUrl || ev.recordingUrl || ev.note) && (
                          <div className="space-y-2 border-t border-stone-100 pt-2 text-[11px]">
                            {ev.minutesData && (
                              <div className="space-y-1.5 rounded-lg border border-stone-200/80 bg-stone-50/70 p-2.5">
                                {ev.minutesData.totalStudents > 0 && (
                                  <div className="flex flex-wrap items-center gap-1.5 font-bold text-stone-800">
                                    <Users className="h-3.5 w-3.5 text-emerald-700" />
                                    <span>
                                      {tr(
                                        `Tham dự: ${ev.minutesData.attendedCount}/${ev.minutesData.totalStudents} phụ huynh`,
                                        `Attended: ${ev.minutesData.attendedCount}/${ev.minutesData.totalStudents} parents`
                                      )}
                                    </span>
                                    {ev.minutesData.absentStudentNames.length > 0 && (
                                      <span className="font-normal text-stone-500">
                                        ({tr('Vắng:', 'Absent:')} {ev.minutesData.absentStudentNames.join(', ')})
                                      </span>
                                    )}
                                    {ev.minutesData.hasFollowUpNeed && (
                                      <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-extrabold text-rose-900">
                                        {tr('Cần Trung tâm xem / hỗ trợ', 'Needs follow-up')}
                                      </span>
                                    )}
                                  </div>
                                )}
                                {ev.minutesData.classSummary && (
                                  <p className="text-stone-700">
                                    <span className="font-bold text-stone-900">
                                      {tr('Tình hình lớp:', 'Class summary:')}{' '}
                                    </span>
                                    {ev.minutesData.classSummary}
                                  </p>
                                )}
                                {ev.minutesData.parentFeedback && (
                                  <p className="text-stone-700">
                                    <span className="font-bold text-stone-900">
                                      {tr('Ý kiến PH / Đề xuất:', 'Parent feedback:')}{' '}
                                    </span>
                                    {ev.minutesData.parentFeedback}
                                  </p>
                                )}
                              </div>
                            )}
                            {!ev.minutesData && ev.note && (
                              <p className="text-stone-600">
                                <span className="font-semibold text-stone-800">
                                  {tr('Ghi chú:', 'Note:')}{' '}
                                </span>
                                {ev.note}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center gap-2">
                              {ev.proofImageUrl && (
                                <button
                                  type="button"
                                  onClick={() => setLightboxUrl(resolveMediaUrl(ev.proofImageUrl))}
                                  className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 font-bold text-stone-800 hover:bg-stone-100"
                                >
                                  <ImageIcon className="h-3.5 w-3.5 text-red-800" />
                                  <span>{tr('Xem ảnh buổi họp', 'View photo')}</span>
                                </button>
                              )}
                              {ev.minutesData?.minutesFileUrl && (
                                <a
                                  href={resolveMediaUrl(ev.minutesData.minutesFileUrl)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-bold text-amber-950 hover:bg-amber-100"
                                >
                                  <Paperclip className="h-3.5 w-3.5" />
                                  <span>{ev.minutesData.minutesFileName || tr('Tệp biên bản', 'Minutes file')}</span>
                                </a>
                              )}
                              {ev.recordingUrl && (
                                <a
                                  href={ev.recordingUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 font-bold text-sky-900 hover:bg-sky-100"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                  <span>{tr('Video buổi họp', 'Video link')}</span>
                                </a>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          </div>
        </div>
      )}

      <ParentMeetingProofModal
        open={Boolean(proofModalState)}
        target={proofModalState?.target || null}
        role="admin"
        mode={proofModalState?.mode || 'complete'}
        onClose={() => setProofModalState(null)}
        onSubmit={async (res) => {
          if (!proofModalState) return;
          await completeMutation.mutateAsync({
            classCode: proofModalState.target.classCode,
            milestoneSession: proofModalState.target.milestoneSession,
            mode: proofModalState.mode,
            ...res,
          });
        }}
      />

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl}
            alt={tr('Minh chứng họp phụ huynh', 'Parent meeting proof')}
            className="max-h-[88vh] max-w-full rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};
