import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Users,
  UserPlus,
  CalendarX2,
  Clock,
  TrendingUp,
  CheckCircle2,
  XCircle,
  ClipboardCheck,
  History,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { ktnApi } from '@/services/api/ktnApiClient';
import { formatVnd } from '@/lib/utils';
import { useI18n } from '@/i18n';
import { useUiStore } from '@/stores/useUiStore';
import {
  KtnAdminAuditLogEntry,
  KtnExecutiveOverviewResponse,
  KtnPendingApprovalItem,
} from '@/types/ktn.types';

interface ExecutiveOverviewPanelProps {
  isDemoMode: boolean;
  onOpenOrder?: (orderId: string) => void;
  onOpenOpsManagers?: () => void;
}

const DEMO_EXECUTIVE_OVERVIEW: KtnExecutiveOverviewResponse = {
  ok: true,
  generatedAt: '2026-11-30T12:00:00.000Z',
  metrics: {
    activeStudentsCount: 295,
    newStudentsThisMonth: 28,
    newStudentsPrevMonth: 22,
    inactiveOrArchivedCount: 8,
    tuitionDebt: {
      attentionClassesCount: 14,
      overdueClassesCount: 5,
      dueSoonClassesCount: 9,
      unpaidStudentsCount: 19,
      remainingVnd: 32500000,
    },
    revenue: {
      thisMonthVnd: 186000000,
      total6MonthsVnd: 842000000,
      monthlySeries: [
        { month: '2026-06', label: 'T6', totalVnd: 112000000, liveVnd: 68000000, videoVnd: 28000000, oneOnOneVnd: 16000000 },
        { month: '2026-07', label: 'T7', totalVnd: 124000000, liveVnd: 74000000, videoVnd: 31000000, oneOnOneVnd: 19000000 },
        { month: '2026-08', label: 'T8', totalVnd: 131000000, liveVnd: 79000000, videoVnd: 33000000, oneOnOneVnd: 19000000 },
        { month: '2026-09', label: 'T9', totalVnd: 142000000, liveVnd: 85000000, videoVnd: 36000000, oneOnOneVnd: 21000000 },
        { month: '2026-10', label: 'T10', totalVnd: 147000000, liveVnd: 88000000, videoVnd: 37000000, oneOnOneVnd: 22000000 },
        { month: '2026-11', label: 'T11', totalVnd: 186000000, liveVnd: 111600000, videoVnd: 46500000, oneOnOneVnd: 27900000 },
      ],
      breakdown: {
        liveClassesVnd: 111600000,
        videoCoursesVnd: 46500000,
        oneOnOneVnd: 27900000,
      },
    },
  },
  pendingApprovals: [],
  recentAuditLogs: [],
  opsManagersCount: 1,
};

function formatCompactMillions(vnd: number): string {
  if (!Number.isFinite(vnd) || vnd <= 0) return '0 đ';
  if (vnd >= 1_000_000_000) {
    return `${(vnd / 1_000_000_000).toFixed(2).replace(/\.00$/, '')} tỷ`;
  }
  if (vnd >= 1_000_000) {
    return `${Math.round(vnd / 1_000_000)} tr`;
  }
  return formatVnd(vnd);
}

function describeAuditAction(entry: KtnAdminAuditLogEntry, tr: (vi: string, en: string) => string): string {
  const map: Record<string, [string, string]> = {
    student_created: ['Tạo mới học viên', 'Created student'],
    student_updated: ['Cập nhật học viên', 'Updated student'],
    student_provision: ['Tạo / cập nhật học viên', 'Created / updated student'],
    student_lifecycle: ['Cập nhật trạng thái học viên', 'Updated student status'],
    student_lifecycle_suspend: ['Tạm khóa tài khoản học viên', 'Suspended student account'],
    student_lifecycle_archive: ['Lưu trữ hồ sơ học viên', 'Archived student profile'],
    student_lifecycle_restore: ['Khôi phục tài khoản học viên', 'Restored student account'],
    student_lifecycle_delete: ['Xóa hồ sơ học viên', 'Deleted student profile'],
    student_class_assign: ['Xếp / chuyển lớp học viên', 'Assigned student class'],
    student_profile_update: ['Cập nhật thông tin học viên', 'Updated student profile'],
    student_course_grant: ['Mở khóa học trực tuyến cho học viên', 'Granted web course to student'],
    student_course_revoke: ['Thu hồi khóa học trực tuyến', 'Revoked online course'],
    student_course_set: ['Cập nhật danh sách khóa học', 'Updated student courses'],
    student_course_duration: ['Gia hạn khóa học trực tuyến', 'Updated course duration'],
    student_course_duration_updated: ['Gia hạn khóa học trực tuyến', 'Updated course duration'],
    admin_reset_password: ['Đặt lại mật khẩu tài khoản', 'Reset account password'],
    tuition_remind: ['Gửi nhắc học phí', 'Sent tuition reminder'],
    tuition_reminder_sent: ['Gửi nhắc học phí', 'Sent tuition reminder'],
    tuition_propose_paid: ['Đề xuất chốt học phí', 'Proposed tuition paid'],
    tuition_paid_proposed: ['Đề xuất chốt học phí', 'Proposed tuition paid'],
    tuition_proposal_approved: ['Duyệt chốt học phí', 'Approved tuition paid'],
    approval_tuition_approved: ['Duyệt chốt học phí', 'Approved tuition paid'],
    tuition_proposal_rejected: ['Từ chối đề xuất học phí', 'Rejected tuition proposal'],
    approval_tuition_rejected: ['Từ chối đề xuất học phí', 'Rejected tuition proposal'],
    tuition_plan_saved: ['Lưu cấu hình kỳ thu học phí', 'Saved tuition plan'],
    tuition_student_updated: ['Cập nhật học phí học viên', 'Updated student tuition'],
    tuition_class_marked_full: ['Xác nhận lớp đã thu đủ học phí', 'Marked class tuition paid full'],
    course_grant_request_created: ['Đề xuất mở khóa học', 'Requested course unlock'],
    class_save: ['Lưu thông tin lớp học', 'Saved class details'],
    class_created: ['Tạo lớp học mới', 'Created new class'],
    class_updated: ['Cập nhật thông tin lớp học', 'Updated class details'],
    class_closed: ['Đóng lớp kết thúc khóa', 'Closed finished class'],
    class_close_requested: ['Đề xuất đóng lớp học', 'Requested class close'],
    class_close_rejected: ['Từ chối đề xuất đóng lớp', 'Rejected class close request'],
    class_reopened: ['Mở lại lớp học', 'Reopened class'],
    class_deleted: ['Xóa lớp học', 'Deleted class'],
    class_schedule_update: ['Cập nhật lịch học lớp', 'Updated class schedule'],
    teacher_save: ['Lưu hồ sơ giáo viên', 'Saved teacher profile'],
    ops_manager_save: ['Cập nhật tài khoản Quản lý vận hành', 'Updated Ops Manager account'],
    ops_manager_created: ['Tạo tài khoản Quản lý vận hành', 'Created Ops Manager account'],
    ops_manager_updated: ['Cập nhật tài khoản Quản lý vận hành', 'Updated Ops Manager account'],
    ops_manager_locked: ['Khóa tài khoản Quản lý vận hành', 'Locked Ops Manager account'],
  };
  const pair = map[entry.action_type];
  if (pair) return tr(pair[0], pair[1]);
  return entry.reason || tr('Thao tác quản trị', 'Admin action');
}

function formatShortDateTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ExecutiveOverviewPanel: React.FC<ExecutiveOverviewPanelProps> = ({
  isDemoMode,
  onOpenOrder,
  onOpenOpsManagers,
}) => {
  const { tr } = useI18n();
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);
  const [auditFilter, setAuditFilter] = useState<'all' | 'ops'>('all');

  const overviewQuery = useQuery<KtnExecutiveOverviewResponse>({
    queryKey: ['ktn-executive-overview', isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getExecutiveOverview !== 'function') {
        return DEMO_EXECUTIVE_OVERVIEW;
      }
      return ktnApi.getExecutiveOverview();
    },
    staleTime: 30_000,
    retry: false,
  });

  const reviewTuitionProposalMutation = useMutation({
    mutationFn: async (payload: {
      id: string;
      decision: 'approve' | 'reject';
      amountPaid?: number;
      reviewNote?: string;
    }) => {
      if (isDemoMode) {
        return { ok: true, id: payload.id, status: payload.decision === 'approve' ? 'approved' : 'rejected' };
      }
      return ktnApi.reviewAdminApproval(payload);
    },
    onSuccess: (_res, vars) => {
      addToast({
        title:
          vars.decision === 'approve'
            ? tr('Đã duyệt chốt học phí cho học viên.', 'Tuition payment approved.')
            : tr('Đã từ chối đề xuất học phí.', 'Tuition proposal rejected.'),
        variant: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-tuition-overview'] });
    },
    onError: (err) => {
      addToast({
        title:
          err instanceof Error
            ? err.message
            : tr('Chưa xử lý được đề xuất.', 'Failed to process proposal.'),
        variant: 'error',
      });
    },
  });

  const reviewCourseRequestMutation = useMutation({
    mutationFn: async (payload: {
      requestId: string;
      decision: 'approve' | 'reject';
    }) => {
      if (isDemoMode) {
        return { ok: true };
      }
      return ktnApi.reviewCourseGrantRequest({
        requestId: payload.requestId,
        decision: payload.decision,
      });
    },
    onSuccess: (_res, vars) => {
      addToast({
        title:
          vars.decision === 'approve'
            ? tr('Đã duyệt mở khóa học cho học viên.', 'Course request approved.')
            : tr('Đã từ chối đề xuất mở khóa học.', 'Course request rejected.'),
        variant: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-course-grant-requests'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-admin-students'] });
    },
    onError: (err) => {
      addToast({
        title:
          err instanceof Error
            ? err.message
            : tr('Chưa xử lý được đề xuất.', 'Failed to review request.'),
        variant: 'error',
      });
    },
  });

  const reviewClassCloseRequestMutation = useMutation({
    mutationFn: async (payload: {
      requestId: string;
      decision: 'approve' | 'reject';
    }) => {
      if (isDemoMode) {
        return { ok: true };
      }
      return ktnApi.reviewClassCloseRequest({
        requestId: payload.requestId,
        decision: payload.decision,
      });
    },
    onSuccess: (_res, vars) => {
      addToast({
        title:
          vars.decision === 'approve'
            ? tr('Đã duyệt đóng lớp học. Chấm công giáo viên vẫn giữ nguyên.', 'Class close approved.')
            : tr('Đã từ chối đề xuất đóng lớp.', 'Class close request rejected.'),
        variant: 'success',
      });
      queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-class-close-requests'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      queryClient.invalidateQueries({ queryKey: ['ktn-classes-closed'] });
      queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
    },
    onError: (err) => {
      addToast({
        title:
          err instanceof Error
            ? err.message
            : tr('Chưa xử lý được đề xuất đóng lớp.', 'Failed to review close request.'),
        variant: 'error',
      });
    },
  });

  const data = overviewQuery.data;
  const metrics = data?.metrics;
  const monthlySeries = metrics?.revenue?.monthlySeries || [];
  const maxBarVnd = useMemo(
    () => Math.max(1, ...monthlySeries.map((m) => Number(m.totalVnd || 0))),
    [monthlySeries]
  );

  const breakdown = metrics?.revenue?.breakdown || {
    liveClassesVnd: 0,
    videoCoursesVnd: 0,
    oneOnOneVnd: 0,
  };
  const breakdownTotal =
    Number(breakdown.liveClassesVnd || 0) +
    Number(breakdown.videoCoursesVnd || 0) +
    Number(breakdown.oneOnOneVnd || 0);

  const livePct = breakdownTotal > 0 ? Math.round((breakdown.liveClassesVnd / breakdownTotal) * 100) : 0;
  const videoPct = breakdownTotal > 0 ? Math.round((breakdown.videoCoursesVnd / breakdownTotal) * 100) : 0;
  const oneOnOnePct = breakdownTotal > 0 ? Math.max(0, 100 - livePct - videoPct) : 0;

  // Donut circumference for r=34 -> 2 * pi * 34 ≈ 213.628
  const donutC = 213.628;
  const liveDash = breakdownTotal > 0 ? (breakdown.liveClassesVnd / breakdownTotal) * donutC : 0;
  const videoDash = breakdownTotal > 0 ? (breakdown.videoCoursesVnd / breakdownTotal) * donutC : 0;
  const oneDash = breakdownTotal > 0 ? (breakdown.oneOnOneVnd / breakdownTotal) * donutC : 0;

  const filteredLogs = useMemo(() => {
    const logs = data?.recentAuditLogs || [];
    if (auditFilter === 'ops') {
      return logs.filter((item) => item.actor_tier === 'ops');
    }
    return logs;
  }, [data?.recentAuditLogs, auditFilter]);

  const handlePendingAction = (item: KtnPendingApprovalItem, decision: 'approve' | 'reject') => {
    if (item.type === 'tuition_proposal') {
      reviewTuitionProposalMutation.mutate({
        id: item.id,
        decision,
        amountPaid: item.proposedAmount,
      });
      return;
    }
    if (item.type === 'course_request') {
      reviewCourseRequestMutation.mutate({
        requestId: item.id,
        decision,
      });
      return;
    }
    if (item.type === 'class_close_request') {
      reviewClassCloseRequestMutation.mutate({
        requestId: item.id,
        decision,
      });
    }
  };

  if (overviewQuery.isError && !data) {
    return (
      <section
        data-testid="executive-overview-error"
        className="flex items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-900"
      >
        <span>{tr('Chưa tải được bảng điều hành cấp cao.', 'Could not load senior overview.')}</span>
        <button
          type="button"
          onClick={() => overviewQuery.refetch()}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-red-800 shadow-2xs"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {tr('Thử lại', 'Retry')}
        </button>
      </section>
    );
  }

  return (
    <section
      data-testid="executive-overview-panel"
      className="space-y-2.5 rounded-2xl border border-amber-200/80 bg-gradient-to-br from-amber-50/50 via-white to-stone-50/70 p-2.5 shadow-2xs sm:p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-red-900 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-100">
            <ShieldCheck className="h-3 w-3" />
            {tr('Bảng điều hành Quản lý cấp cao', 'Senior Executive View')}
          </div>
          <h2 className="mt-1 font-display text-sm font-extrabold text-stone-900 sm:text-base">
            {tr('5 chỉ số sức khỏe Học viện', '5 Academy Health Metrics')}
          </h2>
        </div>

        {onOpenOpsManagers && (
          <button
            type="button"
            data-testid="open-ops-managers-btn"
            onClick={onOpenOpsManagers}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-stone-800 shadow-2xs hover:border-red-300 hover:text-red-900"
          >
            <Users className="h-3.5 w-3.5 text-red-800" />
            {tr('Quản lý vận hành', 'Ops Managers')}
            {typeof data?.opsManagersCount === 'number' && (
              <span className="rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] font-extrabold text-stone-700">
                {data.opsManagersCount}
              </span>
            )}
          </button>
        )}
      </div>

      {/* 5 Leadership Metric Cards */}
      <div
        data-testid="executive-5-metrics"
        className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5 sm:gap-2.5"
      >
        <div
          data-testid="exec-metric-active-students"
          className="rounded-xl border border-stone-200/90 bg-white p-2.5 shadow-2xs"
        >
          <div className="flex items-center justify-between gap-1 text-emerald-700">
            <span className="truncate text-[11px] font-semibold text-stone-600">
              {tr('Học viên đang học', 'Active students')}
            </span>
            <Users className="h-3.5 w-3.5 shrink-0" />
          </div>
          <p className="mt-1 font-display text-lg font-extrabold text-stone-900">
            {overviewQuery.isLoading ? '...' : metrics?.activeStudentsCount ?? 0}
          </p>
          <p className="mt-0.5 truncate text-[10px] text-stone-500">
            {tr('Lớp trực tiếp & tự học', 'Live & self-paced')}
          </p>
        </div>

        <div
          data-testid="exec-metric-new-students"
          className="rounded-xl border border-stone-200/90 bg-white p-2.5 shadow-2xs"
        >
          <div className="flex items-center justify-between gap-1 text-amber-700">
            <span className="truncate text-[11px] font-semibold text-stone-600">
              {tr('Học viên mới', 'New this month')}
            </span>
            <UserPlus className="h-3.5 w-3.5 shrink-0" />
          </div>
          <p className="mt-1 font-display text-lg font-extrabold text-amber-800">
            {overviewQuery.isLoading ? '...' : `+${metrics?.newStudentsThisMonth ?? 0}`}
          </p>
          <p className="mt-0.5 truncate text-[10px] text-stone-500">
            {tr(
              `Tháng trước: ${metrics?.newStudentsPrevMonth ?? 0} em`,
              `Last month: ${metrics?.newStudentsPrevMonth ?? 0}`
            )}
          </p>
        </div>

        <div
          data-testid="exec-metric-inactive-students"
          className="rounded-xl border border-stone-200/90 bg-white p-2.5 shadow-2xs"
        >
          <div className="flex items-center justify-between gap-1 text-stone-600">
            <span className="truncate text-[11px] font-semibold text-stone-600">
              {tr('Nghỉ / Bảo lưu', 'Paused / Archived')}
            </span>
            <CalendarX2 className="h-3.5 w-3.5 shrink-0" />
          </div>
          <p className="mt-1 font-display text-lg font-extrabold text-stone-800">
            {overviewQuery.isLoading ? '...' : metrics?.inactiveOrArchivedCount ?? 0}
          </p>
          <p className="mt-0.5 truncate text-[10px] text-stone-500">
            {tr('Cần theo dõi giữ chân', 'Retention watch')}
          </p>
        </div>

        <div
          data-testid="exec-metric-tuition-debt"
          className="rounded-xl border border-rose-200/90 bg-rose-50/50 p-2.5 shadow-2xs"
        >
          <div className="flex items-center justify-between gap-1 text-rose-700">
            <span className="truncate text-[11px] font-semibold text-rose-900">
              {tr('Công nợ học phí', 'Tuition debt')}
            </span>
            <Clock className="h-3.5 w-3.5 shrink-0" />
          </div>
          <p className="mt-1 font-display text-lg font-extrabold text-rose-800">
            {overviewQuery.isLoading
              ? '...'
              : tr(
                  `${metrics?.tuitionDebt?.attentionClassesCount ?? 0} lớp`,
                  `${metrics?.tuitionDebt?.attentionClassesCount ?? 0} classes`
                )}
          </p>
          <p className="mt-0.5 truncate text-[10px] text-rose-800/80">
            {tr(
              `Còn thu ${formatCompactMillions(metrics?.tuitionDebt?.remainingVnd ?? 0)}`,
              `Due ${formatCompactMillions(metrics?.tuitionDebt?.remainingVnd ?? 0)}`
            )}
          </p>
        </div>

        <div
          data-testid="exec-metric-revenue"
          className="col-span-2 rounded-xl border border-red-200/90 bg-red-50/60 p-2.5 shadow-2xs sm:col-span-1"
        >
          <div className="flex items-center justify-between gap-1 text-red-800">
            <span className="truncate text-[11px] font-semibold text-red-950">
              {tr('Doanh thu thực thu', 'Verified revenue')}
            </span>
            <TrendingUp className="h-3.5 w-3.5 shrink-0" />
          </div>
          <p className="mt-1 font-display text-lg font-extrabold text-red-900">
            {overviewQuery.isLoading
              ? '...'
              : formatCompactMillions(metrics?.revenue?.thisMonthVnd ?? 0)}
          </p>
          <p className="mt-0.5 truncate text-[10px] text-red-900/75">
            {tr(
              `Chỉ cấp cao được xem · 6 tháng: ${formatCompactMillions(metrics?.revenue?.total6MonthsVnd ?? 0)}`,
              `Senior only · 6m: ${formatCompactMillions(metrics?.revenue?.total6MonthsVnd ?? 0)}`
            )}
          </p>
        </div>
      </div>

      {/* 2 Lightweight SVG Charts */}
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
        {/* 6-Month Bar Chart */}
        <div
          data-testid="exec-chart-revenue-6m"
          className="rounded-xl border border-stone-200/90 bg-white p-3 shadow-2xs"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-stone-900">
              {tr('Doanh thu 6 tháng gần đây', '6-month revenue trend')}
            </p>
            <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-800">
              {tr('Chỉ chị xem', 'Senior only')}
            </span>
          </div>

          <div className="mt-2 w-full">
            <svg
              viewBox="0 0 300 108"
              className="h-28 w-full overflow-visible"
              role="img"
              aria-label={tr('Biểu đồ doanh thu 6 tháng', '6-month revenue chart')}
            >
              {monthlySeries.map((item, idx) => {
                const slotW = 300 / Math.max(1, monthlySeries.length);
                const barW = Math.min(28, slotW * 0.56);
                const x = idx * slotW + (slotW - barW) / 2;
                const ratio = maxBarVnd > 0 ? Number(item.totalVnd || 0) / maxBarVnd : 0;
                const barH = Math.max(8, Math.round(ratio * 66));
                const y = 78 - barH;
                const isLatest = idx === monthlySeries.length - 1;
                return (
                  <g key={item.month}>
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx={5}
                      fill={isLatest ? '#991b1b' : '#f59e0b'}
                      fillOpacity={isLatest ? 0.95 : 0.65 + idx * 0.06}
                    />
                    <text
                      x={x + barW / 2}
                      y={y - 4}
                      textAnchor="middle"
                      fontSize="8.5"
                      fontWeight="700"
                      fill="#57534e"
                    >
                      {item.totalVnd > 0 ? formatCompactMillions(item.totalVnd).replace(' đ', '') : '0'}
                    </text>
                    <text
                      x={x + barW / 2}
                      y={96}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="700"
                      fill="#44403c"
                    >
                      {item.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Revenue Breakdown Donut Chart */}
        <div
          data-testid="exec-chart-revenue-breakdown"
          className="rounded-xl border border-stone-200/90 bg-white p-3 shadow-2xs"
        >
          <p className="text-xs font-bold text-stone-900">
            {tr('Cơ cấu nguồn thu', 'Revenue breakdown')}
          </p>

          <div className="mt-2 flex items-center gap-3">
            <svg
              viewBox="0 0 92 92"
              className="h-24 w-24 shrink-0"
              role="img"
              aria-label={tr('Cơ cấu nguồn thu', 'Revenue breakdown chart')}
            >
              <circle cx="46" cy="46" r="34" fill="none" stroke="#f5f5f4" strokeWidth="12" />
              {breakdownTotal > 0 && (
                <>
                  <circle
                    cx="46"
                    cy="46"
                    r="34"
                    fill="none"
                    stroke="#991b1b"
                    strokeWidth="12"
                    strokeDasharray={`${liveDash} ${donutC}`}
                    transform="rotate(-90 46 46)"
                  />
                  <circle
                    cx="46"
                    cy="46"
                    r="34"
                    fill="none"
                    stroke="#d97706"
                    strokeWidth="12"
                    strokeDasharray={`${videoDash} ${donutC}`}
                    strokeDashoffset={-liveDash}
                    transform="rotate(-90 46 46)"
                  />
                  <circle
                    cx="46"
                    cy="46"
                    r="34"
                    fill="none"
                    stroke="#047857"
                    strokeWidth="12"
                    strokeDasharray={`${oneDash} ${donutC}`}
                    strokeDashoffset={-(liveDash + videoDash)}
                    transform="rotate(-90 46 46)"
                  />
                </>
              )}
              <text
                x="46"
                y="49"
                textAnchor="middle"
                fontSize="11"
                fontWeight="800"
                fill="#1c1917"
              >
                {breakdownTotal > 0 ? '100%' : '0%'}
              </text>
            </svg>

            <div className="min-w-0 flex-1 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 truncate text-stone-700">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-red-800" />
                  {tr('Lớp trực tiếp', 'Live classes')}
                </span>
                <span className="shrink-0 font-bold text-stone-900">{livePct}%</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 truncate text-stone-700">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-amber-600" />
                  {tr('Khóa tự học', 'Video courses')}
                </span>
                <span className="shrink-0 font-bold text-stone-900">{videoPct}%</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 truncate text-stone-700">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-700" />
                  {tr('1 kèm 1 & Gia sư', '1-on-1 & Tutor')}
                </span>
                <span className="shrink-0 font-bold text-stone-900">{oneOnOnePct}%</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Pending Approvals + Ops Audit Trail */}
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        {/* Pending Approvals Queue */}
        <div
          data-testid="exec-pending-approvals"
          className="rounded-xl border border-stone-200/90 bg-white p-3 shadow-2xs"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <ClipboardCheck className="h-4 w-4 text-red-800" />
              <p className="text-xs font-bold text-stone-900">
                {tr('Hộp thư chờ chị duyệt', 'Pending Approvals')}
              </p>
            </div>
            <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-900">
              {(data as (KtnExecutiveOverviewResponse & { pendingApprovalsCount?: number }) | undefined)
                ?.pendingApprovalsCount ?? data?.pendingApprovals?.length ?? 0}
            </span>
          </div>

          <div className="mt-2 space-y-2">
            {!data?.pendingApprovals || data.pendingApprovals.length === 0 ? (
              <p className="rounded-xl bg-stone-50 px-3 py-2.5 text-xs text-stone-500">
                {tr('Hiện không có đề xuất hay đơn hàng nào chờ duyệt.', 'No items waiting for approval.')}
              </p>
            ) : (
              data.pendingApprovals.slice(0, 6).map((item) => (
                <div
                  key={`${item.type}-${item.id}`}
                  data-testid={`exec-approval-item-${item.id}`}
                  className="rounded-xl border border-stone-200/80 bg-stone-50/70 p-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-stone-900">{item.title}</p>
                      <p className="mt-0.5 text-[11px] text-stone-600">{item.subtitle}</p>
                      {item.note && (
                        <p className="mt-1 text-[11px] italic text-stone-500">“{item.note}”</p>
                      )}
                    </div>
                    <span className="shrink-0 text-[10px] font-medium text-stone-400">
                      {formatShortDateTime(item.createdAt)}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {item.type === 'order_pending' ? (
                      <button
                        type="button"
                        onClick={() => item.orderId && onOpenOrder?.(item.orderId)}
                        className="min-h-[34px] rounded-lg bg-red-800 px-3 py-1 text-xs font-bold text-white hover:bg-red-900"
                      >
                        {tr('Xem chi tiết', 'View order')}
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          data-testid={`exec-approve-${item.id}`}
                          disabled={
                            reviewTuitionProposalMutation.isPending ||
                            reviewCourseRequestMutation.isPending ||
                            reviewClassCloseRequestMutation.isPending
                          }
                          onClick={() => handlePendingAction(item, 'approve')}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {item.type === 'tuition_proposal'
                            ? tr('Duyệt chốt', 'Approve paid')
                            : item.type === 'class_close_request'
                              ? tr('Duyệt đóng lớp', 'Approve close')
                              : tr('Duyệt mở khóa', 'Approve')}
                        </button>
                        <button
                          type="button"
                          data-testid={`exec-reject-${item.id}`}
                          disabled={
                            reviewTuitionProposalMutation.isPending ||
                            reviewCourseRequestMutation.isPending ||
                            reviewClassCloseRequestMutation.isPending
                          }
                          onClick={() => handlePendingAction(item, 'reject')}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-60"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          {tr('Từ chối', 'Reject')}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Audit Trail */}
        <div
          data-testid="exec-audit-logs"
          className="rounded-xl border border-stone-200/90 bg-white p-3 shadow-2xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <History className="h-4 w-4 text-amber-700" />
              <p className="text-xs font-bold text-stone-900">
                {tr('Nhật ký thao tác', 'Activity History')}
              </p>
            </div>

            <div className="inline-flex rounded-lg bg-stone-100 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                data-testid="audit-filter-all"
                onClick={() => setAuditFilter('all')}
                className={`rounded-md px-2 py-1 ${
                  auditFilter === 'all' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600'
                }`}
              >
                {tr('Tất cả', 'All')}
              </button>
              <button
                type="button"
                data-testid="audit-filter-ops"
                onClick={() => setAuditFilter('ops')}
                className={`rounded-md px-2 py-1 ${
                  auditFilter === 'ops' ? 'bg-white text-red-900 shadow-2xs' : 'text-stone-600'
                }`}
              >
                {tr('Quản lý dưới', 'Ops Managers')}
              </button>
            </div>
          </div>

          <div className="mt-2 max-h-60 space-y-1.5 overflow-y-auto pr-0.5">
            {filteredLogs.length === 0 ? (
              <p className="rounded-xl bg-stone-50 px-3 py-2.5 text-xs text-stone-500">
                {tr('Chưa có thao tác nào được ghi nhận.', 'No recorded actions yet.')}
              </p>
            ) : (
              filteredLogs.slice(0, 12).map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-start justify-between gap-2 rounded-lg border border-stone-100 bg-stone-50/60 px-2.5 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-stone-900">
                      {describeAuditAction(entry, tr)}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-stone-600">
                      {entry.actor_name || entry.actor_email}
                      {entry.actor_tier === 'ops'
                        ? ` · ${tr('Quản lý vận hành', 'Ops Manager')}`
                        : entry.actor_tier === 'senior'
                        ? ` · ${tr('Quản lý cấp cao', 'Senior Admin')}`
                        : ''}
                      {entry.target_id ? ` · ${entry.target_id}` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 text-[10px] text-stone-400">
                    {formatShortDateTime(entry.created_at)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
