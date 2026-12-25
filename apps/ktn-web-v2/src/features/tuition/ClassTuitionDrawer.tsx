import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Loader2,
  Pencil,
  Save,
  Search,
  Send,
  ShieldCheck,
  X,
  RotateCcw,
} from 'lucide-react';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { useI18n } from '@/i18n';
import { CalendarDatePicker, formatYmdToVnDisplay } from '@/components/ui/CalendarDatePicker';
import type {
  KtnClassTuitionRollup,
  KtnTuitionOverlayMode,
  KtnTuitionRecordStatus,
  KtnTuitionStudentRow,
} from '@/types/ktn.types';
import {
  formatTuitionVnd,
  getClassTuitionBadgeMeta,
  getStudentTuitionBadgeMeta,
} from './tuitionUtils';

export interface ClassTuitionDrawerProps {
  classCode: string | null;
  className?: string;
  initialRollup?: KtnClassTuitionRollup | null;
  onClose: () => void;
}

export const ClassTuitionDrawer: React.FC<ClassTuitionDrawerProps> = ({
  classCode,
  className,
  initialRollup,
  onClose,
}) => {
  const { tr } = useI18n();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const addToast = useUiStore((s) => s.addToast);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const isOpsManager = user?.role === 'admin' && user?.adminTier === 'ops';

  const cleanCode = String(classCode || '').trim().toUpperCase();

  const detailQuery = useQuery({
    queryKey: ['ktn-tuition-class', cleanCode, isDemoMode],
    queryFn: async () => {
      if (isDemoMode && initialRollup) {
        return {
          ok: true,
          todayYmd: new Date().toISOString().slice(0, 10),
          tuition: initialRollup,
        };
      }
      return ktnApi.getClassTuition(cleanCode);
    },
    enabled: Boolean(cleanCode),
  });

  const rollup = detailQuery.data?.tuition || initialRollup || null;

  const [cycleLabel, setCycleLabel] = useState('');
  const [defaultAmount, setDefaultAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [warnDaysBefore, setWarnDaysBefore] = useState('5');
  const [overlayMode, setOverlayMode] = useState<KtnTuitionOverlayMode>('gentle_banner');
  const [strictLock, setStrictLock] = useState(false);
  const [bankNote, setBankNote] = useState('');

  const [studentSearch, setStudentSearch] = useState('');
  const [studentFilter, setStudentFilter] = useState<'all' | 'unpaid' | 'paid'>('all');
  const [notifyTeacherOnRemind, setNotifyTeacherOnRemind] = useState(true);
  const [editingStudentEmail, setEditingStudentEmail] = useState<string | null>(null);
  const [editAmountDue, setEditAmountDue] = useState('');
  const [editAmountPaid, setEditAmountPaid] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editNote, setEditNote] = useState('');
  const [confirmNewCycle, setConfirmNewCycle] = useState(false);
  const [confirmMarkFull, setConfirmMarkFull] = useState(false);
  const [proposeAmountByEmail, setProposeAmountByEmail] = useState<Record<string, string>>({});
  const [datePickerOpen, setDatePickerOpen] = useState(false);

  useEffect(() => {
    if (!cleanCode) setDatePickerOpen(false);
    setConfirmNewCycle(false);
    setConfirmMarkFull(false);
  }, [cleanCode]);

  useEffect(() => {
    if (!rollup) return;
    setCycleLabel(rollup.cycleLabel || '');
    setDefaultAmount(rollup.defaultAmount ? String(rollup.defaultAmount) : '');
    setDueDate(rollup.dueDate || '');
    setWarnDaysBefore(String(rollup.warnDaysBefore || 5));
    setOverlayMode(rollup.overlayMode || 'gentle_banner');
    setStrictLock(Boolean(rollup.strictLock));
    setBankNote(rollup.bankNote || '');
  }, [rollup?.classCode, rollup?.updatedAt]);

  const invalidateTuition = () => {
    void queryClient.invalidateQueries({ queryKey: ['ktn-tuition-overview'] });
    void queryClient.invalidateQueries({ queryKey: ['ktn-tuition-class', cleanCode] });
    void queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] });
    void queryClient.invalidateQueries({ queryKey: ['ktn-student-my-tuition'] });
  };

  const savePlanMutation = useMutation({
    mutationFn: async (opts?: { rollNewCycle?: boolean }) =>
      ktnApi.saveClassTuition(cleanCode, {
        cycleLabel: cycleLabel.trim(),
        defaultAmount: Math.max(0, Number(defaultAmount || 0) || 0),
        dueDate: dueDate.trim() || null,
        warnDaysBefore: Math.min(30, Math.max(1, Number(warnDaysBefore || 5) || 5)),
        overlayMode,
        strictLock,
        bankNote: bankNote.trim(),
        ...(opts?.rollNewCycle ? { rollNewCycle: true } : {}),
      }),
    onSuccess: (res, vars) => {
      invalidateTuition();
      if (vars?.rollNewCycle) {
        setConfirmNewCycle(false);
      }
      addToast({
        title: vars?.rollNewCycle
          ? tr('Đã mở kỳ thu học phí mới cho lớp', 'Started new tuition cycle')
          : tr('Đã lưu cấu hình thu phí lớp', 'Saved class tuition settings'),
        variant: 'success',
      });
      if (res?.tuition) {
        queryClient.setQueryData(['ktn-tuition-class', cleanCode, isDemoMode], {
          ok: true,
          todayYmd: res.todayYmd,
          tuition: res.tuition,
        });
      }
    },
    onError: (err) => {
      addToast({
        title: tr('Không lưu được cấu hình thu phí', 'Failed to save tuition settings'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const markFullMutation = useMutation({
    mutationFn: async (payload: { markedFullyPaid: boolean; markAllStudentsPaid?: boolean }) =>
      ktnApi.markClassTuitionFull(cleanCode, payload),
    onSuccess: (res, vars) => {
      invalidateTuition();
      if (vars.markedFullyPaid) {
        setConfirmMarkFull(false);
      }
      if (res?.tuition) {
        queryClient.setQueryData(['ktn-tuition-class', cleanCode, isDemoMode], {
          ok: true,
          todayYmd: res.todayYmd,
          tuition: res.tuition,
        });
      }
      addToast({
        title: vars.markedFullyPaid
          ? tr(`Đã báo lớp ${cleanCode} THU ĐỦ — tắt mọi nhắc phí`, `Class ${cleanCode} marked FULLY PAID`)
          : tr(`Đã mở lại theo dõi thu phí lớp ${cleanCode}`, `Reopened tuition collection for ${cleanCode}`),
        variant: 'success',
      });
    },
    onError: (err) => {
      addToast({
        title: tr('Cập nhật trạng thái lớp thất bại', 'Could not update class full status'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const updateStudentMutation = useMutation({
    mutationFn: async (payload: {
      studentEmail: string;
      status?: KtnTuitionRecordStatus;
      amountDue?: number;
      amountPaid?: number;
      dueDate?: string | null;
      note?: string;
      clearTransferClaim?: boolean;
      rejectProposal?: boolean;
    }) =>
      ktnApi.updateStudentTuition(
        cleanCode,
        payload as Parameters<typeof ktnApi.updateStudentTuition>[1]
      ),
    onSuccess: (res) => {
      invalidateTuition();
      if (res?.tuition) {
        queryClient.setQueryData(['ktn-tuition-class', cleanCode, isDemoMode], {
          ok: true,
          todayYmd: res.todayYmd,
          tuition: res.tuition,
        });
      }
      setEditingStudentEmail(null);
      addToast({
        title: tr('Đã cập nhật trạng thái học phí học viên', 'Updated student tuition'),
        variant: 'success',
      });
    },
    onError: (err) => {
      addToast({
        title: tr('Không cập nhật được học phí', 'Update failed'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const remindMutation = useMutation({
    mutationFn: async (vars: { studentEmail?: string }) =>
      ktnApi.sendTuitionReminders({
        classCode: cleanCode,
        ...(vars.studentEmail ? { studentEmail: vars.studentEmail } : {}),
        notifyTeacher: !vars.studentEmail && notifyTeacherOnRemind,
      }),
    onSuccess: (res) => {
      invalidateTuition();
      addToast({
        title:
          res.sentCount > 0
            ? tr(`Đã gửi nhắc phí tới ${res.sentCount} học viên`, `Sent reminders to ${res.sentCount} students`)
            : res.message || tr('Không có học viên cần nhắc thêm', 'No pending students to remind'),
        description: res.teacherNotified
          ? tr('Đã gửi kèm thông báo cho Giáo viên phụ trách lớp.', 'Also notified the class teacher.')
          : undefined,
        variant: res.sentCount > 0 ? 'success' : 'default',
      });
    },
    onError: (err) => {
      addToast({
        title: tr('Gửi nhắc phí thất bại', 'Reminder dispatch failed'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const proposePaidMutation = useMutation({
    mutationFn: async (vars: { studentEmail: string; amountPaid?: number; note?: string }) =>
      ktnApi.proposeTuitionPaid({
        classCode: cleanCode,
        studentEmail: vars.studentEmail,
        ...(vars.amountPaid !== undefined ? { amountPaid: vars.amountPaid } : {}),
        ...(vars.note ? { note: vars.note } : {}),
      }),
    onSuccess: (_res, vars) => {
      invalidateTuition();
      void queryClient.invalidateQueries({ queryKey: ['ktn-executive-overview'] });
      addToast({
        title: tr('Đã gửi đề xuất chốt học phí lên Quản lý cấp cao', 'Submitted tuition proposal'),
        description: tr(
          `Đang chờ cấp cao duyệt cho ${vars.studentEmail}.`,
          `Waiting for Senior Admin approval for ${vars.studentEmail}.`
        ),
        variant: 'success',
      });
    },
    onError: (err) => {
      addToast({
        title: tr('Chưa gửi được đề xuất chốt phí', 'Could not submit proposal'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const filteredStudents = useMemo<KtnTuitionStudentRow[]>(() => {
    const list = rollup?.students || [];
    const q = studentSearch.trim().toLowerCase();
    return list.filter((s) => {
      if (studentFilter === 'paid' && s.effectiveStatus !== 'paid' && s.effectiveStatus !== 'exempt') {
        return false;
      }
      if (studentFilter === 'unpaid' && (s.effectiveStatus === 'paid' || s.effectiveStatus === 'exempt')) {
        return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        String(s.phone || '').toLowerCase().includes(q)
      );
    });
  }, [rollup?.students, studentSearch, studentFilter]);

  const isBusy =
    savePlanMutation.isPending ||
    markFullMutation.isPending ||
    updateStudentMutation.isPending ||
    remindMutation.isPending ||
    proposePaidMutation.isPending;

  useEffect(() => {
    if (!cleanCode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !datePickerOpen && !isBusy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cleanCode, datePickerOpen, isBusy, onClose]);

  if (!cleanCode) return null;

  const classBadge = rollup ? getClassTuitionBadgeMeta(rollup.classStatus) : null;

  return (
    <div
      data-testid="class-tuition-drawer"
      role="dialog"
      aria-modal="true"
      aria-label={tr(`Quản lý thu phí lớp ${cleanCode}`, `Tuition management for ${cleanCode}`)}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 sm:p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-stone-50 px-4 py-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-sm font-extrabold text-stone-900 sm:text-base">
                {tr('Thu học phí lớp', 'Class Tuition')}: {cleanCode}
              </h2>
              {classBadge && (
                <span
                  data-testid="tuition-drawer-status-badge"
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${classBadge.pillClass}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${classBadge.dotClass}`} />
                  {classBadge.labelVi}
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-[11px] text-stone-500">
              {className || rollup?.className || cleanCode}
              {rollup?.teacherName ? ` · ${tr('Giáo viên:', 'Teacher:')} ${rollup.teacherName}` : ''}
            </p>
          </div>
          <button
            type="button"
            data-testid="tuition-drawer-close-btn"
            onClick={onClose}
            aria-label={tr('Đóng', 'Close')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-500 hover:bg-stone-100 hover:text-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 text-xs">
          {detailQuery.isLoading && !rollup ? (
            <div className="flex items-center justify-center py-10 text-stone-500">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-red-800" />
              {tr('Đang tải dữ liệu học phí...', 'Loading tuition details...')}
            </div>
          ) : (
            <>
              {/* Quick Full-Class Status Banner */}
              <div
                className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 ${
                  rollup?.markedFullyPaid
                    ? 'border-emerald-300 bg-emerald-50/90 text-emerald-950'
                    : rollup?.classStatus === 'overdue'
                      ? 'border-rose-200 bg-rose-50/80 text-rose-950'
                      : 'border-amber-200 bg-amber-50/70 text-stone-900'
                }`}
              >
                <div className="space-y-0.5">
                  <p className="flex items-center gap-1.5 font-bold">
                    {rollup?.markedFullyPaid ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                    ) : rollup?.classStatus === 'overdue' ? (
                      <AlertTriangle className="h-4 w-4 text-rose-700" />
                    ) : (
                      <Clock className="h-4 w-4 text-amber-700" />
                    )}
                    <span>
                      {rollup?.markedFullyPaid
                        ? tr(
                            'Lớp đã báo THU ĐỦ — toàn bộ thông báo nhắc phí của lớp đang tắt.',
                            'Class marked FULLY PAID — all student reminders silenced.'
                          )
                        : isOpsManager
                        ? tr(
                            `Đã đóng ${rollup?.paidCount || 0}/${rollup?.totalStudents || 0} học viên · Cần nhắc ${rollup?.unpaidCount || 0} học viên`,
                            `Paid ${rollup?.paidCount || 0}/${rollup?.totalStudents || 0} · Pending ${rollup?.unpaidCount || 0}`
                          )
                        : tr(
                            `Đã thu ${rollup?.paidCount || 0}/${rollup?.totalStudents || 0} học viên (${formatTuitionVnd(rollup?.totalCollectedVnd)}) · Còn thiếu ${formatTuitionVnd(rollup?.remainingVnd)}`,
                            `Paid ${rollup?.paidCount || 0}/${rollup?.totalStudents || 0} (${formatTuitionVnd(rollup?.totalCollectedVnd)})`
                          )}
                    </span>
                  </p>
                  <p className="text-[11px] opacity-80">
                    {isOpsManager
                      ? tr(
                          'Quản lý vận hành có thể gửi nhắc học phí và bấm "Báo đề xuất đã đóng" để Quản lý cấp cao duyệt chốt.',
                          'Ops managers can remind students and propose paid status for Senior Admin approval.'
                        )
                      : tr(
                          'Khi cả lớp đã đóng xong, bấm "Báo lớp đã thu đủ" để xác nhận ngay và không hiện nhắc phí nữa.',
                          'Click "Mark Class Paid Full" to confirm completion and stop reminders.'
                        )}
                  </p>
                </div>

                {!isOpsManager && (
                  <div className="flex flex-wrap items-center gap-2">
                    {rollup?.markedFullyPaid ? (
                      <button
                        type="button"
                        data-testid="tuition-unmark-full-btn"
                        disabled={markFullMutation.isPending}
                        onClick={() =>
                          markFullMutation.mutate({ markedFullyPaid: false })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 font-bold text-stone-800 hover:bg-stone-100 disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>{tr('Mở lại theo dõi thu phí', 'Reopen Collection')}</span>
                      </button>
                    ) : confirmMarkFull ? (
                      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-2.5 py-1.5">
                        <span className="text-[11px] font-bold text-emerald-950">
                          {tr('Xác nhận lớp đã thu đủ & tắt nhắc phí?', 'Confirm paid full & stop reminders?')}
                        </span>
                        <button
                          type="button"
                          data-testid="tuition-mark-full-confirm-btn"
                          disabled={markFullMutation.isPending}
                          onClick={() =>
                            markFullMutation.mutate({
                              markedFullyPaid: true,
                              markAllStudentsPaid: true,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                        >
                          <ShieldCheck className="h-3 w-3" />
                          <span>{tr('Xác nhận đã thu đủ', 'Confirm paid full')}</span>
                        </button>
                        <button
                          type="button"
                          data-testid="tuition-mark-full-cancel-btn"
                          disabled={markFullMutation.isPending}
                          onClick={() => setConfirmMarkFull(false)}
                          className="rounded-lg border border-stone-300 bg-stone-50 px-2 py-1 text-[11px] font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-50"
                        >
                          {tr('Hủy', 'Cancel')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        data-testid="tuition-mark-full-btn"
                        disabled={markFullMutation.isPending}
                        onClick={() => setConfirmMarkFull(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-1.5 font-bold text-white shadow-2xs hover:bg-emerald-800 disabled:opacity-50"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>{tr('Báo lớp đã thu đủ', 'Mark Class Paid Full')}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Cycle Config Form (Senior Admin only) */}
              {!isOpsManager && (
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="font-display text-xs font-extrabold text-stone-900">
                    {tr('Cài đặt kỳ thu phí & chế độ nhắc học sinh', 'Cycle & Student Reminder Mode')}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {confirmNewCycle ? (
                      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1">
                        <span className="text-[11px] font-bold text-amber-950">
                          {tr('Đặt lại chưa đóng cho kỳ mới?', 'Reset ledger for new cycle?')}
                        </span>
                        <button
                          type="button"
                          data-testid="tuition-new-cycle-confirm-btn"
                          disabled={savePlanMutation.isPending}
                          onClick={() => savePlanMutation.mutate({ rollNewCycle: true })}
                          className="inline-flex items-center gap-1 rounded-md bg-amber-700 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-amber-800 disabled:opacity-50"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>{tr('Xác nhận mở kỳ mới', 'Confirm new cycle')}</span>
                        </button>
                        <button
                          type="button"
                          data-testid="tuition-new-cycle-cancel-btn"
                          disabled={savePlanMutation.isPending}
                          onClick={() => setConfirmNewCycle(false)}
                          className="rounded-md border border-stone-300 bg-white px-2 py-0.5 text-[11px] font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-50"
                        >
                          {tr('Hủy', 'Cancel')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        data-testid="tuition-new-cycle-btn"
                        disabled={savePlanMutation.isPending}
                        onClick={() => setConfirmNewCycle(true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-50"
                        title={tr('Đặt lại trạng thái chưa đóng cho kỳ thu mới', 'Reset all non-exempt students for new cycle')}
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>{tr('+ Mở kỳ thu mới', '+ New Cycle')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="tuition-save-plan-btn"
                      disabled={savePlanMutation.isPending}
                      onClick={() => savePlanMutation.mutate(undefined)}
                      className="inline-flex items-center gap-1 rounded-lg bg-red-800 px-3 py-1 text-[11px] font-bold text-white hover:bg-red-900 disabled:opacity-50"
                    >
                      <Save className="h-3 w-3" />
                      <span>{tr('Lưu kỳ thu', 'Save Plan')}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  <div>
                    <label className="mb-0.5 block text-[11px] font-semibold text-stone-600">
                      {tr('Tên kỳ thu', 'Cycle label')}
                    </label>
                    <input
                      type="text"
                      data-testid="tuition-cycle-label-input"
                      value={cycleLabel}
                      onChange={(e) => setCycleLabel(e.target.value)}
                      placeholder={tr('VD: Học phí Tháng 12', 'e.g. Dec Cycle')}
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[11px] font-semibold text-stone-600">
                      {tr('Mức học phí mặc định (đ)', 'Default amount (VND)')}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={10000}
                      data-testid="tuition-default-amount-input"
                      value={defaultAmount}
                      onChange={(e) => setDefaultAmount(e.target.value)}
                      placeholder="2900000"
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[11px] font-semibold text-stone-600">
                      {tr('Hạn đóng phí', 'Due date')}
                    </label>
                    <CalendarDatePicker
                      value={dueDate}
                      onChange={setDueDate}
                      testId="tuition-due-date-input"
                      placeholder={tr('Chọn ngày (dd/mm/yyyy)', 'Select date')}
                      allowClear
                      ariaLabel={tr('Hạn đóng phí', 'Due date')}
                      onOpenChange={setDatePickerOpen}
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[11px] font-semibold text-stone-600">
                      {tr('Nhắc trước (ngày)', 'Warn days before')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      data-testid="tuition-warn-days-input"
                      value={warnDaysBefore}
                      onChange={(e) => setWarnDaysBefore(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[11px] font-semibold text-stone-600">
                      {tr('Cách hiện với học viên', 'Student popup mode')}
                    </label>
                    <select
                      data-testid="tuition-overlay-mode-select"
                      value={overlayMode}
                      onChange={(e) => setOverlayMode(e.target.value as KtnTuitionOverlayMode)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs font-semibold"
                    >
                      <option value="gentle_banner">{tr('Nhắc nhẹ + hộp thoại ngày hạn', 'Gentle + Due modal')}</option>
                      <option value="blocking_modal">{tr('Chèn hộp thoại sớm (<=2 ngày)', 'Modal <=2d before due')}</option>
                    </select>
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <input
                    type="text"
                    value={bankNote}
                    onChange={(e) => setBankNote(e.target.value)}
                    placeholder={tr('Ghi chú thêm cho phụ huynh khi đóng phí (tùy chọn)...', 'Optional payment note for parents...')}
                    className="min-w-[220px] flex-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px]"
                  />
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-stone-700">
                    <input
                      type="checkbox"
                      data-testid="tuition-strict-lock-checkbox"
                      checked={strictLock}
                      onChange={(e) => setStrictLock(e.target.checked)}
                      className="accent-red-800"
                    />
                    <span>{tr('Bắt buộc xác nhận trước khi vào học (khi quá hạn)', 'Require acknowledgement when overdue')}</span>
                  </label>
                </div>
              </div>
              )}

              {/* Student Roster Controls */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 rounded-xl bg-stone-100 p-1">
                    {(
                      [
                        { id: 'all', label: tr(`Tất cả (${rollup?.totalStudents || 0})`, `All (${rollup?.totalStudents || 0})`) },
                        { id: 'unpaid', label: tr(`Cần đóng (${rollup?.unpaidCount || 0})`, `Pending (${rollup?.unpaidCount || 0})`) },
                        { id: 'paid', label: tr(`Đã xong (${(rollup?.paidCount || 0) + (rollup?.exemptCount || 0)})`, `Done`) },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setStudentFilter(f.id)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                          studentFilter === f.id
                            ? 'bg-red-800 text-white'
                            : 'text-stone-700 hover:bg-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-stone-400" />
                    <input
                      type="search"
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder={tr('Tìm tên, mã học viên, email, SĐT...', 'Search student...')}
                      className="w-full rounded-xl border border-stone-200 bg-white py-1.5 pl-8 pr-2.5 text-xs"
                    />
                  </div>
                </div>

                {!detailQuery.data?.tuition &&
                Boolean(initialRollup?.studentsOmitted) &&
                (detailQuery.isLoading || detailQuery.isFetching) ? (
                  <div className="flex items-center justify-center rounded-xl border border-dashed border-stone-200 bg-stone-50 p-6 text-stone-500">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin text-red-800" />
                    {tr('Đang tải danh sách học viên...', 'Loading students...')}
                  </div>
                ) : filteredStudents.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-6 text-center text-stone-500">
                    {tr('Chưa có học viên nào khớp bộ lọc hiện tại.', 'No students match the current filter.')}
                  </div>
                ) : (
                  <div className="divide-y divide-stone-100 rounded-xl border border-stone-200">
                    {filteredStudents.map((stu) => {
                      const badge = getStudentTuitionBadgeMeta(stu.effectiveStatus, stu.daysUntilDue);
                      const isPaid = stu.effectiveStatus === 'paid';
                      const isEditing = editingStudentEmail === stu.email;

                      return (
                        <div key={stu.email} className="space-y-2 p-2.5 hover:bg-stone-50/70">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-stone-900">{stu.name}</span>
                                {stu.code && (
                                  <span className="font-mono text-[10px] text-stone-500">
                                    ({stu.code})
                                  </span>
                                )}
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.pillClass}`}
                                >
                                  {badge.labelVi}
                                </span>
                                {stu.transferClaimedAt && !isPaid && (
                                  <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-900">
                                    {tr('Học viên báo đã chuyển', 'Student claimed paid')}
                                  </span>
                                )}
                                {stu.teacherReportedAt && !isPaid && (
                                  <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-900">
                                    {(() => {
                                      const role = String(
                                        (stu as KtnTuitionStudentRow & { proposedByRole?: string }).proposedByRole || ''
                                      ).toLowerCase();
                                      const isOpsReport = role
                                        ? role === 'admin' || role === 'ops'
                                        : /(?:quản\s*lý|\bops\b|\badmin\b)/i.test(String(stu.teacherReportNote || ''));
                                      return isOpsReport
                                        ? tr('Quản lý báo đã chuyển', 'Ops reported paid')
                                        : tr('Giáo viên báo đã chuyển', 'Teacher reported paid');
                                    })()}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-stone-500">
                                {stu.email}
                                {stu.dueDate
                                  ? ` · ${tr('Hạn:', 'Due:')} ${formatYmdToVnDisplay(stu.dueDate) || stu.dueDate}`
                                  : ''}
                                {` · ${tr('Cần đóng:', 'Due amount:')} ${formatTuitionVnd(stu.amountDue)}`}
                                {stu.amountPaid > 0
                                  ? ` · ${tr('Đã nộp:', 'Paid:')} ${formatTuitionVnd(stu.amountPaid)}`
                                  : ''}
                                {stu.reminderCount > 0
                                  ? ` · ${tr(`Đã nhắc ${stu.reminderCount} lần`, `Reminded ${stu.reminderCount}x`)}`
                                  : ''}
                              </p>
                              {(stu.note || stu.transferNote || stu.teacherReportNote) && (
                                <p className="text-[11px] italic text-stone-600">
                                  {stu.transferNote || stu.teacherReportNote || stu.note}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {!isOpsManager ? (
                                <>
                                  <button
                                    type="button"
                                    data-testid={`tuition-toggle-paid-${stu.email}`}
                                    disabled={updateStudentMutation.isPending}
                                    onClick={() =>
                                      updateStudentMutation.mutate({
                                        studentEmail: stu.email,
                                        status: isPaid ? 'unpaid' : 'paid',
                                        amountDue: stu.amountDue || rollup?.defaultAmount || 0,
                                        amountPaid: isPaid ? 0 : stu.amountDue || rollup?.defaultAmount || 0,
                                      })
                                    }
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                                      isPaid
                                        ? 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
                                        : 'border-emerald-300 bg-emerald-700 text-white hover:bg-emerald-800'
                                    }`}
                                  >
                                    <CheckCircle2 className="h-3 w-3" />
                                    <span>{isPaid ? tr('Hoàn tác', 'Undo') : tr('Đã đóng', 'Mark Paid')}</span>
                                  </button>
                                  {!isPaid && (stu.transferClaimedAt || stu.teacherReportedAt) && (
                                    <button
                                      type="button"
                                      data-testid={`tuition-reject-claim-${stu.email}`}
                                      disabled={updateStudentMutation.isPending}
                                      onClick={() =>
                                        updateStudentMutation.mutate({
                                          studentEmail: stu.email,
                                          clearTransferClaim: true,
                                          ...(stu.teacherReportedAt ? { rejectProposal: true } : {}),
                                        })
                                      }
                                      className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                                    >
                                      <X className="h-3 w-3" />
                                      <span>{tr('Từ chối báo CK', 'Reject claim')}</span>
                                    </button>
                                  )}
                                </>
                              ) : (
                                !isPaid &&
                                stu.effectiveStatus !== 'exempt' && (() => {
                                  const defaultDueVal = Math.max(
                                    0,
                                    (stu.amountDue || rollup?.defaultAmount || 0) - (stu.amountPaid || 0)
                                  ) || (stu.amountDue || rollup?.defaultAmount || 0);
                                  const draftAmtStr =
                                    proposeAmountByEmail[stu.email] !== undefined
                                      ? proposeAmountByEmail[stu.email]
                                      : String(defaultDueVal || '');
                                  return (
                                    <div className="inline-flex items-center gap-1">
                                      <input
                                        type="number"
                                        min={0}
                                        step={10000}
                                        data-testid={`tuition-propose-amount-${stu.email}`}
                                        value={draftAmtStr}
                                        onChange={(e) =>
                                          setProposeAmountByEmail((prev) => ({
                                            ...prev,
                                            [stu.email]: e.target.value,
                                          }))
                                        }
                                        placeholder={tr('Số tiền', 'Amount')}
                                        aria-label={tr('Số tiền đề xuất đã đóng', 'Proposed paid amount')}
                                        className="w-24 rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[11px] font-semibold text-stone-900 focus:border-indigo-500 focus:outline-none"
                                      />
                                      <button
                                        type="button"
                                        data-testid={`tuition-propose-paid-${stu.email}`}
                                        disabled={proposePaidMutation.isPending || rollup?.markedFullyPaid}
                                        onClick={() => {
                                          const parsedAmt = Math.max(0, Math.round(Number(draftAmtStr || 0) || 0));
                                          const submitAmt = parsedAmt > 0 ? parsedAmt : defaultDueVal;
                                          proposePaidMutation.mutate({
                                            studentEmail: stu.email,
                                            amountPaid: submitAmt,
                                            note:
                                              submitAmt < (stu.amountDue || rollup?.defaultAmount || 0)
                                                ? tr(
                                                    `Quản lý vận hành báo đã nhận CK đợt (${formatTuitionVnd(submitAmt)})`,
                                                    `Ops manager proposed partial payment (${submitAmt})`
                                                  )
                                                : tr(
                                                    'Quản lý vận hành báo đã nhận chuyển khoản (chờ cấp cao duyệt)',
                                                    'Ops manager proposed paid'
                                                  ),
                                          });
                                        }}
                                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-900 hover:bg-indigo-100 disabled:opacity-50"
                                      >
                                        <CheckCircle2 className="h-3 w-3" />
                                        <span>{tr('Báo đề xuất đã đóng', 'Propose Paid')}</span>
                                      </button>
                                    </div>
                                  );
                                })()
                              )}

                              {!isPaid && stu.effectiveStatus !== 'exempt' && (
                                <button
                                  type="button"
                                  data-testid={`tuition-remind-student-${stu.email}`}
                                  disabled={remindMutation.isPending || rollup?.markedFullyPaid}
                                  onClick={() => remindMutation.mutate({ studentEmail: stu.email })}
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-40"
                                >
                                  <Bell className="h-3 w-3" />
                                  <span>{tr('Nhắc học viên', 'Remind')}</span>
                                </button>
                              )}

                              {!isOpsManager && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isEditing) {
                                      setEditingStudentEmail(null);
                                    } else {
                                      setEditingStudentEmail(stu.email);
                                      setEditAmountDue(String(stu.amountDue || rollup?.defaultAmount || 0));
                                      setEditAmountPaid(String(stu.amountPaid || 0));
                                      setEditDueDate(stu.dueDate || dueDate || '');
                                      setEditNote(stu.note || '');
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
                                >
                                  <Pencil className="h-3 w-3" />
                                  <span>{tr('Sửa', 'Edit')}</span>
                                </button>
                              )}
                            </div>
                          </div>

                          {!isOpsManager && isEditing && (
                            <div className="grid grid-cols-1 gap-2 rounded-lg border border-stone-200 bg-stone-50 p-2 sm:grid-cols-5">
                              <input
                                type="number"
                                min={0}
                                step={10000}
                                data-testid={`tuition-edit-due-${stu.email}`}
                                value={editAmountDue}
                                onChange={(e) => setEditAmountDue(e.target.value)}
                                placeholder={tr('Cần đóng (đ)', 'Amount due')}
                                aria-label={tr('Số tiền cần đóng', 'Amount due')}
                                className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs"
                              />
                              <input
                                type="number"
                                min={0}
                                value={editAmountPaid}
                                onChange={(e) => setEditAmountPaid(e.target.value)}
                                placeholder={tr('Đã đóng (đ)', 'Paid amount')}
                                aria-label={tr('Số tiền đã đóng', 'Amount paid')}
                                className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs"
                              />
                              <CalendarDatePicker
                                value={editDueDate}
                                onChange={setEditDueDate}
                                placeholder={tr('Hạn đóng', 'Due date')}
                                allowClear
                                ariaLabel={tr('Hạn đóng phí học viên', 'Student due date')}
                                onOpenChange={setDatePickerOpen}
                              />
                              <input
                                type="text"
                                value={editNote}
                                onChange={(e) => setEditNote(e.target.value)}
                                placeholder={tr('Ghi chú (chia 2 đợt, xin lùi...)', 'Note...')}
                                className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs"
                              />
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const paidNum = Math.max(0, Number(editAmountPaid || 0) || 0);
                                    const dueNum = Math.max(
                                      0,
                                      Math.round(
                                        Number(editAmountDue !== '' ? editAmountDue : (stu.amountDue || rollup?.defaultAmount || 0)) || 0
                                      )
                                    );
                                    const nextSt: KtnTuitionRecordStatus =
                                      paidNum > 0 && paidNum < dueNum
                                        ? 'partial'
                                        : paidNum >= dueNum && dueNum > 0
                                          ? 'paid'
                                          : 'unpaid';
                                    updateStudentMutation.mutate({
                                      studentEmail: stu.email,
                                      status: nextSt,
                                      amountDue: dueNum,
                                      amountPaid: paidNum,
                                      dueDate: editDueDate || null,
                                      note: editNote,
                                    });
                                  }}
                                  className="rounded-lg bg-red-800 px-2.5 py-1 text-[11px] font-bold text-white"
                                >
                                  {tr('Lưu', 'Save')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateStudentMutation.mutate({
                                      studentEmail: stu.email,
                                      status: 'exempt',
                                      note: editNote || tr('Miễn giảm / Bảo lưu', 'Exempt'),
                                    })
                                  }
                                  className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-[11px] font-semibold text-stone-700"
                                >
                                  {tr('Miễn', 'Exempt')}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 bg-stone-50 px-4 py-3 text-xs">
          <label className="flex items-center gap-1.5 font-semibold text-stone-700">
            <input
              type="checkbox"
              checked={notifyTeacherOnRemind}
              onChange={(e) => setNotifyTeacherOnRemind(e.target.checked)}
              className="accent-red-800"
            />
            <span>{tr('Gửi thông báo kèm cho Giáo viên phụ trách lớp', 'Also notify class teacher')}</span>
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="tuition-remind-all-btn"
              disabled={remindMutation.isPending || rollup?.markedFullyPaid || (rollup?.unpaidCount || 0) === 0}
              onClick={() => remindMutation.mutate({})}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-1.5 font-bold text-white hover:bg-amber-700 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{tr('Nhắc tất cả học viên đến hạn', 'Remind All Due')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 font-bold text-stone-700 hover:bg-stone-100"
            >
              {tr('Đóng', 'Close')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
