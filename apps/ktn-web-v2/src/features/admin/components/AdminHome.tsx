import React, { Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ClipboardList,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  UserPlus,
  MessageSquare,
  UserCheck,
  ShieldCheck,
  BookOpen,
  HelpCircle,
  FileText,
} from 'lucide-react';
import { ktnApi } from '@/services/api/ktnApiClient';
import { lazyWithRetry } from '@/lib/lazyWithRetry';

const ExecutiveOverviewPanel = lazyWithRetry(() =>
  import('@/features/admin/components/ExecutiveOverviewPanel').then((m) => ({
    default: m.ExecutiveOverviewPanel,
  }))
);
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { DEMO_CLASSES } from '@/lib/demoData';
import { formatVnd } from '@/lib/utils';
import { translateCourseTitle, useI18n } from '@/i18n';
import { KtnClassItem, KtnOrder, KtnStudentRecord } from '@/types/ktn.types';
import {
  QuickActionTile,
  SectionHeading,
  CompactListItem,
  MobileTaskList,
  EmptyState,
} from '@/components/shared/CompactUi';

export const AdminHome: React.FC = () => {
  const { lang, tr } = useI18n();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const isOpsManager = user?.role === 'admin' && user?.adminTier === 'ops';

  const ordersQuery = useQuery<KtnOrder[]>({
    queryKey: ['ktn-admin-orders', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) {
        return [
          {
            order_id: 'ORD-261105',
            student_name: 'Bé Phạm Gia Hân',
            student_email: 'giahan@khongtunhi.com',
            phone: '0987654321',
            course_id: '6adadba969897b0002482ca5',
            course_name: 'Khóa học Tiêu Chuẩn New HSK 1 (3.0)',
            amount: 360000,
            payment_method: 'VietQR',
            payment_status: 'paid',
            approval_status: 'pending',
            created_at: new Date().toISOString(),
          },
        ];
      }
      return ktnApi.getOrders();
    },
    enabled: (Boolean(user) || isDemoMode) && !isOpsManager,
  });

  const studentsQuery = useQuery<{ items: KtnStudentRecord[]; totalCount: number }>({
    queryKey: ['ktn-admin-students', 'home-unassigned', user?.email, isDemoMode],
    queryFn: async ({ signal }) => {
      if (isDemoMode) {
        return {
          items: [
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
            },
          ],
          totalCount: 1,
        };
      }
      const res = await ktnApi.searchStudents(
        { classCode: 'NONE', limit: 20, offset: 0 },
        signal
      );
      const items = res.items || res.students || [];
      return {
        items,
        totalCount: Number.isFinite(res.totalCount) ? res.totalCount : items.length,
      };
    },
    enabled: Boolean(user) || isDemoMode,
  });

  const classesQuery = useQuery<KtnClassItem[]>({
    queryKey: ['ktn-classes', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return DEMO_CLASSES;
      return ktnApi.getClasses();
    },
    enabled: Boolean(user) || isDemoMode,
  });

  const tuitionOverviewQuery = useQuery({
    queryKey: ['ktn-tuition-overview', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getTuitionOverview !== 'function') return null;
      return ktnApi.getTuitionOverview({ summary: true });
    },
    enabled: Boolean(user) && !isDemoMode,
    staleTime: 60_000,
    retry: false,
  });

  const forumSummaryQuery = useQuery<{ openCount: number }>({
    queryKey: ['ktn-teacher-forum-summary', user?.email, 'admin', isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return { openCount: 2 };
      const res = await ktnApi.getForumQuestions({ status: 'open', summaryOnly: true });
      return {
        openCount: Number(
          res.summary?.unansweredCount ??
            res.summary?.openCount ??
            res.openCount ??
            res.questions?.length ??
            0
        ),
      };
    },
    enabled: Boolean(user) || isDemoMode,
    staleTime: 45_000,
    retry: false,
  });

  const consultationAlertsQuery = useQuery<{ waitingCount: number }>({
    queryKey: ['ktn-admin-consultations-alerts', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode) return { waitingCount: 2 };
      if (typeof ktnApi?.getConsultationAlerts !== 'function') return { waitingCount: 0 };
      const res = await ktnApi.getConsultationAlerts();
      const waiting = Number(res?.waitingCount || 0);
      const unread = Number(res?.unreadCount || 0);
      return { waitingCount: waiting > 0 ? waiting : unread };
    },
    enabled: Boolean(user) || isDemoMode,
    staleTime: 30_000,
    retry: false,
  });

  const openForumCount = Number(forumSummaryQuery.data?.openCount || 0);
  const waitingConsultationsCount = Number(consultationAlertsQuery.data?.waitingCount || 0);
  const tuitionSummary = tuitionOverviewQuery.data?.summary;
  const attentionTuitionCount =
    Number(tuitionSummary?.overdueClasses || 0) + Number(tuitionSummary?.dueSoonClasses || 0);

  const ordersList = ordersQuery.data || [];
  const studentsList = studentsQuery.data?.items || [];
  const classesList = classesQuery.data ?? (isDemoMode ? DEMO_CLASSES : []);

  const pendingOrders = isOpsManager
    ? []
    : ordersList.filter((o) => o.approval_status === 'pending');
  const unassignedStudents = studentsList.filter((s) => !s.class_code);
  const unassignedTotalCount = studentsQuery.data?.totalCount ?? unassignedStudents.length;
  const activeClasses = classesList.filter((c) => c.active !== false);

  const hasApiError =
    !isDemoMode &&
    ((!isOpsManager && ordersQuery.isError) || studentsQuery.isError || classesQuery.isError);

  return (
    <div
      data-testid="admin-home-page"
      data-role-home="admin"
      data-admin-tier={isOpsManager ? 'ops' : 'senior'}
      className="space-y-3 sm:space-y-4"
    >
      {/* Khối Tư vấn ưu tiên #1 cho cả 2 cấp Quản lý */}
      <button
        type="button"
        data-testid="admin-home-consultations-top"
        onClick={() => navigate('/admin/consultations')}
        className="flex w-full items-center justify-between gap-3 rounded-2xl border border-red-200 bg-gradient-to-r from-red-800 to-red-700 px-3.5 py-3 text-left text-white shadow-sm transition-colors hover:from-red-900 hover:to-red-800"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
            <MessageSquare className="h-5 w-5 text-amber-200" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-extrabold">
              {tr('Tư vấn khách hàng', 'Customer Consultations')}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-red-100">
              {waitingConsultationsCount > 0
                ? tr(
                    `${waitingConsultationsCount} khách đang chờ nhận tư vấn`,
                    `${waitingConsultationsCount} leads waiting for reply`
                  )
                : tr(
                    'Hộp thư tiếp nhận khách từ Web & Gia sư K12',
                    'Customer inbox from Web & K12 Tutor'
                  )}
            </p>
          </div>
        </div>
        <span className="shrink-0 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-extrabold text-stone-950 shadow-2xs">
          {tr('Mở hộp thư →', 'Open inbox →')}
        </span>
      </button>

      {/* Compact 3-Metric Summary Strip */}
      <section
        data-testid="admin-compact-summary"
        className="grid grid-cols-3 gap-2 sm:gap-3"
      >
        {isOpsManager ? (
          <button
            type="button"
            data-testid="admin-quick-tuition-attention"
            onClick={() => navigate('/admin/classes?tuition=attention')}
            className="min-h-[44px] rounded-xl border border-stone-200/90 bg-white px-2.5 py-2 text-left shadow-2xs transition-colors hover:border-rose-300 sm:p-2.5"
          >
            <p className="truncate text-[11px] font-semibold text-stone-500">
              {tr('Lớp cần nhắc phí', 'Tuition due')}
            </p>
            <p
              data-testid="admin-kpi-tuition-attention"
              className="mt-0.5 font-display text-lg font-extrabold text-rose-800 sm:text-xl"
            >
              {tuitionOverviewQuery.isLoading ? '...' : attentionTuitionCount}
            </p>
          </button>
        ) : (
          <button
            type="button"
            data-testid="admin-quick-orders"
            onClick={() => navigate('/admin/orders')}
            className="min-h-[44px] rounded-xl border border-stone-200/90 bg-white px-2.5 py-2 text-left shadow-2xs transition-colors hover:border-red-300 sm:p-2.5"
          >
            <p className="truncate text-[11px] font-semibold text-stone-500">
              {tr('Đơn chờ duyệt', 'Pending orders')}
            </p>
            <p
              data-testid="admin-kpi-pending-orders"
              className="mt-0.5 font-display text-lg font-extrabold text-red-800 sm:text-xl"
            >
              {ordersQuery.isLoading ? '...' : pendingOrders.length}
            </p>
          </button>
        )}

        <button
          type="button"
          onClick={() => navigate('/admin/students')}
          className="min-h-[44px] rounded-xl border border-stone-200/90 bg-white px-2.5 py-2 text-left shadow-2xs transition-colors hover:border-amber-300 sm:p-2.5"
        >
          <p className="truncate text-[11px] font-semibold text-stone-500">
            {tr('Chưa xếp lớp', 'Unassigned')}
          </p>
          <p
            data-testid="admin-kpi-unassigned-students"
            className="mt-0.5 font-display text-lg font-extrabold text-amber-700 sm:text-xl"
          >
            {studentsQuery.isLoading ? '...' : unassignedTotalCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => navigate('/admin/classes')}
          className="min-h-[44px] rounded-xl border border-stone-200/90 bg-white px-2.5 py-2 text-left shadow-2xs transition-colors hover:border-emerald-300 sm:p-2.5"
        >
          <p className="truncate text-[11px] font-semibold text-stone-500">
            {tr('Lớp hoạt động', 'Active classes')}
          </p>
          <p
            data-testid="admin-kpi-active-classes"
            className="mt-0.5 font-display text-lg font-extrabold text-emerald-700 sm:text-xl"
          >
            {classesQuery.isLoading ? '...' : activeClasses.length}
          </p>
        </button>
      </section>

      {hasApiError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
        >
          <div className="flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-700" />
            <span>{tr('Chưa tải được dữ liệu quản trị.', 'Could not load admin data.')}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              ordersQuery.refetch();
              studentsQuery.refetch();
              classesQuery.refetch();
              tuitionOverviewQuery.refetch();
              forumSummaryQuery.refetch();
              consultationAlertsQuery.refetch();
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-red-800"
          >
            <RotateCcw className="h-3 w-3" />
            {tr('Thử lại', 'Retry')}
          </button>
        </div>
      )}

      {/* Quick shortcuts only for sections not already represented in the 3 KPI cards above */}
      <section
        data-testid="admin-quick-actions"
        className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3"
      >
        <QuickActionTile
          icon={MessageSquare}
          label={tr('Tư vấn', 'Consultations')}
          status={
            waitingConsultationsCount > 0
              ? tr(`${waitingConsultationsCount} khách chờ nhận`, `${waitingConsultationsCount} waiting`)
              : tr('Hộp thư khách hàng', 'Customer inbox')
          }
          accent="red"
          testId="admin-quick-consultations"
          onClick={() => navigate('/admin/consultations')}
        />

        {isOpsManager ? (
          <>
            <QuickActionTile
              icon={UserPlus}
              label={tr('Học viên', 'Students')}
              status={tr('Xếp lớp & hỗ trợ học tập', 'Assign & support')}
              accent="red"
              testId="admin-quick-students"
              onClick={() => navigate('/admin/students')}
            />
            <QuickActionTile
              icon={BookOpen}
              label={tr('Lớp học & Lịch', 'Classes & Schedule')}
              status={tr('Điểm danh & nhắc học phí', 'Attendance & tuition')}
              accent="red"
              testId="admin-quick-classes"
              onClick={() => navigate('/admin/classes')}
            />
            <QuickActionTile
              icon={FileText}
              label={tr('Bài viết', 'Articles')}
              status={tr('Quản lý bài viết', 'Manage articles')}
              accent="stone"
              testId="admin-quick-blog"
              onClick={() => navigate('/admin/blog')}
            />
          </>
        ) : null}

        <QuickActionTile
          icon={UserPlus}
          label={tr('Tạo TK Tư vấn', 'Advisor Accounts')}
          status={
            isOpsManager
              ? tr('Quản lý Tư vấn viên', 'Manage advisors')
              : tr('Cấp tài khoản & mật khẩu', 'Create & hand over')
          }
          accent="red"
          testId="admin-quick-advisors"
          onClick={() => navigate('/admin/consultations?tab=settings')}
        />

        <QuickActionTile
          icon={BookOpen}
          label={tr('Kho bài giảng', 'Lecture Library')}
          status={tr('Đăng tải & quản lý theo lộ', 'Upload & manage by track')}
          accent="red"
          testId="admin-quick-lectures"
          onClick={() => navigate('/admin/lectures')}
        />

        <QuickActionTile
          icon={UserCheck}
          label={tr('Giáo viên', 'Teachers')}
          status={tr('Danh sách & phân lớp', 'Roster & classes')}
          accent="stone"
          testId="admin-quick-teachers"
          onClick={() => navigate('/admin/teachers')}
        />

        <QuickActionTile
          icon={HelpCircle}
          label={tr('Diễn đàn', 'Forum')}
          status={
            openForumCount > 0
              ? tr(`${openForumCount} bài chờ xử lý`, `${openForumCount} pending`)
              : tr('Hỏi đáp & bài tập', 'Q&A & homework')
          }
          accent="red"
          testId="admin-quick-forum"
          onClick={() => navigate('/admin/forum')}
        />

        {!isOpsManager && (
          <QuickActionTile
            icon={ShieldCheck}
            label={tr('Quản lý vận hành', 'Ops Managers')}
            status={tr('Cấp & khóa tài khoản cấp dưới', 'Manage junior admins')}
            accent="stone"
            testId="admin-quick-ops-managers"
            onClick={() => navigate('/admin/more#ops-managers')}
          />
        )}
      </section>

      {!isOpsManager && (
        <Suspense fallback={null}>
          <ExecutiveOverviewPanel
            isDemoMode={isDemoMode}
            onOpenOrder={(orderId) =>
              navigate(`/admin/orders?orderId=${encodeURIComponent(orderId)}`)
            }
            onOpenOpsManagers={() => navigate('/admin/more#ops-managers')}
          />
        </Suspense>
      )}

      {/* Gentle Tuition Attention Banner */}
      {attentionTuitionCount > 0 && (
        <button
          type="button"
          data-testid="admin-tuition-alert-strip"
          onClick={() => navigate('/admin/classes?tuition=attention')}
          className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-xs shadow-2xs transition-colors ${
            Number(tuitionSummary?.overdueClasses || 0) > 0
              ? 'border-rose-300 bg-rose-50/90 text-rose-950 hover:bg-rose-100/70'
              : 'border-amber-300 bg-amber-50/90 text-amber-950 hover:bg-amber-100/70'
          }`}
        >
          <div className="min-w-0">
            <p className="font-bold">
              {tr(
                `Thu học phí: ${tuitionSummary?.overdueClasses || 0} lớp có HS quá hạn · ${tuitionSummary?.dueSoonClasses || 0} lớp sắp đến hạn`,
                `Tuition: ${tuitionSummary?.overdueClasses || 0} overdue · ${tuitionSummary?.dueSoonClasses || 0} due soon`
              )}
            </p>
            <p className="mt-0.5 text-[11px] opacity-85">
              {tr(
                `Còn ${tuitionSummary?.totalUnpaidStudents || 0} lượt HS cần đóng (${tuitionSummary?.paidFullClasses || 0} lớp đã thu đủ) — Bấm để xem các lớp nổi lên đầu`,
                `${tuitionSummary?.totalUnpaidStudents || 0} pending students — tap to open`
              )}
            </p>
          </div>
          <span className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-red-900 shadow-2xs">
            {tr('Xem ngay →', 'Review →')}
          </span>
        </button>
      )}

      {/* Việc cần xử lý: Đơn chờ duyệt & Học viên chưa xếp lớp */}
      <section className="space-y-2">
        <SectionHeading
          title={tr('Việc cần xử lý', 'Action Queue')}
          count={pendingOrders.length + unassignedTotalCount}
          actionLabel={
            isOpsManager
              ? tr('Mở học viên →', 'Open students →')
              : tr('Mở đơn hàng →', 'Open orders →')
          }
          onAction={() => navigate(isOpsManager ? '/admin/students' : '/admin/orders')}
        />

        {pendingOrders.length === 0 && unassignedStudents.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title={tr('Đã xử lý hết công việc', 'All caught up')}
            description={tr(
              'Không có đơn đăng ký tồn đọng hoặc học viên chờ xếp lớp.',
              'No pending orders or unassigned students.'
            )}
          />
        ) : (
          <MobileTaskList testId="admin-action-queue">
            {pendingOrders.slice(0, 6).map((ord) => {
              const payLabel =
                ord.payment_detailed_status === 'verified_paid' ||
                ord.payment_status === 'paid'
                  ? tr('Đã xác minh tiền thực nhận', 'Payment verified')
                  : ord.payment_detailed_status === 'customer_reported'
                  ? tr('Khách báo đã chuyển khoản', 'Transfer reported')
                  : ord.payment_detailed_status === 'verifying_tx'
                  ? tr('Chờ kiểm tra giao dịch', 'Verifying transaction')
                  : ord.payment_detailed_status === 'amount_mismatch'
                  ? tr('Thanh toán sai/thiếu', 'Amount mismatch')
                  : ord.payment_detailed_status === 'refunded' ||
                    ord.payment_status === 'refunded'
                  ? tr('Hoàn tiền', 'Refunded')
                  : tr('Chưa thanh toán', 'Unpaid');
              return (
                <CompactListItem
                  key={ord.order_id}
                  unread={ord.approval_status === 'pending'}
                  onClick={() =>
                    navigate(`/admin/orders?orderId=${encodeURIComponent(ord.order_id)}`)
                  }
                  icon={
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
                      <ClipboardList className="h-4 w-4" />
                    </div>
                  }
                  title={`${ord.student_name} · ${ord.order_id}`}
                  subtitle={`${translateCourseTitle(ord.course_name, lang)} · ${formatVnd(ord.amount)} · ${payLabel}`}
                  rightAction={
                    <button
                      type="button"
                      data-testid={`admin-home-open-order-${ord.order_id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(
                          `/admin/orders?orderId=${encodeURIComponent(ord.order_id)}`
                        );
                      }}
                      className="min-h-[36px] rounded-lg bg-red-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-900"
                    >
                      {tr('Xem chi tiết', 'View details')}
                    </button>
                  }
                />
              );
            })}

            {unassignedStudents.slice(0, 4).map((stu) => (
              <CompactListItem
                key={stu.code || stu.email}
                icon={
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-50 text-red-800">
                    <UserPlus className="h-4 w-4" />
                  </div>
                }
                title={stu.name}
                subtitle={`${stu.email} · ${
                  stu.class_code
                    ? tr(`Lớp ${stu.class_code}`, `Class ${stu.class_code}`)
                    : tr('Chưa xếp lớp', 'Unassigned')
                }`}
                rightAction={
                  <button
                    type="button"
                    data-testid={`admin-home-open-student-${stu.email}`}
                    onClick={() =>
                      navigate(`/admin/students?email=${encodeURIComponent(stu.email)}`)
                    }
                    className="min-h-[36px] rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-bold text-red-900 hover:bg-red-100"
                  >
                    {tr('Xếp lớp', 'Assign')}
                  </button>
                }
              />
            ))}
          </MobileTaskList>
        )}
      </section>
    </div>
  );
};
