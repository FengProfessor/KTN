import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCircle2, Copy, Check, Send, AlertTriangle, X } from 'lucide-react';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useUiStore } from '@/stores/useUiStore';
import { useI18n } from '@/i18n';
import type { KtnClassTuitionRollup } from '@/types/ktn.types';
import {
  buildTuitionZaloReminderText,
  formatTuitionVnd,
  getClassTuitionBadgeMeta,
  getStudentTuitionBadgeMeta,
} from './tuitionUtils';

export interface TeacherTuitionModalProps {
  rollup: KtnClassTuitionRollup;
  focusStudentEmail?: string | null;
  onClose: () => void;
}

export const TeacherTuitionModal: React.FC<TeacherTuitionModalProps> = ({
  rollup,
  focusStudentEmail,
  onClose,
}) => {
  const { tr } = useI18n();
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);

  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);
  const [reportingEmail, setReportingEmail] = useState<string | null>(null);
  const [reportNote, setReportNote] = useState('');

  const invalidateTuition = () => {
    void queryClient.invalidateQueries({ queryKey: ['ktn-tuition-overview'] });
    void queryClient.invalidateQueries({ queryKey: ['ktn-tuition-class', rollup.classCode] });
  };

  const remindMutation = useMutation({
    mutationFn: async (vars: { studentEmail?: string }) =>
      ktnApi.sendTuitionReminders({
        classCode: rollup.classCode,
        ...(vars.studentEmail ? { studentEmail: vars.studentEmail } : {}),
      }),
    onSuccess: (res) => {
      invalidateTuition();
      addToast({
        title:
          res.sentCount > 0
            ? tr(`Đã gửi nhắc nhẹ học phí tới ${res.sentCount} phụ huynh/HS`, `Sent reminder to ${res.sentCount} students`)
            : res.message || tr('Không có học viên cần nhắc thêm', 'No pending students'),
        variant: res.sentCount > 0 ? 'success' : 'default',
      });
    },
    onError: (err) => {
      addToast({
        title: tr('Không gửi được nhắc phí', 'Reminder failed'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const reportMutation = useMutation({
    mutationFn: async (vars: { studentEmail: string; note: string }) =>
      ktnApi.teacherReportTuitionTransfer({
        classCode: rollup.classCode,
        studentEmail: vars.studentEmail,
        note: vars.note,
      }),
    onSuccess: () => {
      invalidateTuition();
      setReportingEmail(null);
      setReportNote('');
      addToast({
        title: tr('Đã báo Quản lý kiểm tra & xác nhận chuyển khoản', 'Reported payment to Admin'),
        variant: 'success',
      });
    },
    onError: (err) => {
      addToast({
        title: tr('Gửi báo cáo thất bại', 'Report failed'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const clsMeta = getClassTuitionBadgeMeta(rollup.classStatus);

  return (
    <div
      data-testid="teacher-tuition-modal"
      role="dialog"
      aria-modal="true"
      aria-label={tr(`Học phí lớp ${rollup.classCode}`, `Tuition for ${rollup.classCode}`)}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs"
    >
      <div className="flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-stone-200 bg-stone-50 px-4 py-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm font-extrabold text-stone-900">
                {tr('Theo dõi học phí lớp', 'Class Tuition')}: {rollup.classCode}
              </h3>
              <span className={`rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${clsMeta.pillClass}`}>
                {clsMeta.labelVi}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-stone-500">
              {rollup.cycleLabel ? `${rollup.cycleLabel} · ` : ''}
              {tr(`Đã đóng ${rollup.paidCount}/${rollup.totalStudents} HS`, `Paid ${rollup.paidCount}/${rollup.totalStudents}`)}
              {rollup.dueDate ? ` · Hạn ${rollup.dueDate}` : ''}
            </p>
          </div>
          <button
            type="button"
            data-testid="teacher-tuition-close-btn"
            onClick={onClose}
            aria-label={tr('Đóng', 'Close')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-500 hover:bg-stone-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-4 text-xs">
          {rollup.markedFullyPaid ? (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 font-semibold text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
              <span>{tr('Lớp này Quản lý đã xác nhận thu đủ kỳ hiện tại.', 'Admin marked this class as fully paid.')}</span>
            </div>
          ) : rollup.overdueCount + rollup.dueSoonCount > 0 ? (
            <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
              <span>
                {tr(
                  `Còn ${rollup.overdueCount} HS quá hạn và ${rollup.dueSoonCount} HS sắp đến hạn. Thầy/cô có thể gửi nhắc nhẹ qua App hoặc sao chép tin nhắn gửi Zalo phụ huynh.`,
                  `${rollup.overdueCount} overdue and ${rollup.dueSoonCount} due soon.`
                )}
              </span>
            </div>
          ) : null}

          <div className="divide-y divide-stone-100 rounded-xl border border-stone-200">
            {[...rollup.students]
              .sort((a, b) => {
                if (!focusStudentEmail) return 0;
                const fa = String(a.email || '').trim().toLowerCase() === focusStudentEmail.toLowerCase();
                const fb = String(b.email || '').trim().toLowerCase() === focusStudentEmail.toLowerCase();
                if (fa === fb) return 0;
                return fa ? -1 : 1;
              })
              .map((stu) => {
              const badge = getStudentTuitionBadgeMeta(stu.effectiveStatus, stu.daysUntilDue);
              const isPaid = stu.effectiveStatus === 'paid' || stu.effectiveStatus === 'exempt';
              const isReporting = reportingEmail === stu.email;
              const isFocused =
                Boolean(focusStudentEmail) &&
                String(stu.email || '').trim().toLowerCase() === String(focusStudentEmail).trim().toLowerCase();

              return (
                <div
                  key={stu.email}
                  className={`space-y-2 p-2.5 ${isFocused ? 'bg-amber-50/60 ring-1 ring-inset ring-amber-300' : ''}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-stone-900">{stu.name}</span>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.pillClass}`}>
                          {badge.labelVi}
                        </span>
                        {stu.transferClaimedAt && !isPaid && (() => {
                          const claimDate = new Date(stu.transferClaimedAt);
                          const claimLabel = Number.isNaN(claimDate.getTime())
                            ? stu.transferClaimedAt
                            : claimDate.toLocaleString('vi-VN', {
                                timeZone: 'Asia/Ho_Chi_Minh',
                                hour: '2-digit',
                                minute: '2-digit',
                                day: '2-digit',
                                month: '2-digit',
                                year: 'numeric',
                              });
                          return (
                            <span
                              data-testid={`teacher-tuition-claimed-${stu.email}`}
                              title={tr(
                                `Phụ huynh báo đã chuyển khoản lúc ${claimLabel}${stu.transferNote ? ` · ${stu.transferNote}` : ''}`,
                                `Transfer claimed at ${claimLabel}`
                              )}
                              className="rounded-full border border-sky-300 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-900"
                            >
                              {tr('PH đã báo CK', 'Transfer Claimed')}
                            </span>
                          );
                        })()}
                      </div>
                      <p className="mt-0.5 text-[11px] text-stone-500">
                        {formatTuitionVnd(stu.remainingAmount || stu.amountDue)}
                        {stu.dueDate ? ` · Hạn: ${stu.dueDate}` : ''}
                        {stu.teacherReportedAt ? ' · Đã báo Quản lý' : ''}
                      </p>
                    </div>

                    {!isPaid && !rollup.markedFullyPaid && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          data-testid={`teacher-tuition-remind-${stu.email}`}
                          disabled={remindMutation.isPending}
                          onClick={() => remindMutation.mutate({ studentEmail: stu.email })}
                          className="inline-flex min-h-[36px] sm:min-h-[30px] items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                        >
                          <Bell className="h-3 w-3" />
                          <span>{tr('Nhắc nhẹ app', 'Remind')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const text = buildTuitionZaloReminderText(rollup, stu);
                            try {
                              await navigator.clipboard.writeText(text);
                              setCopiedEmail(stu.email);
                              addToast({
                                title: tr('Đã sao chép mẫu nhắn Zalo cho phụ huynh', 'Copied Zalo message'),
                                variant: 'success',
                              });
                            } catch {
                              addToast({
                                title: tr('Không sao chép tự động được', 'Copy manually'),
                                variant: 'warning',
                              });
                            }
                          }}
                          className="inline-flex min-h-[36px] sm:min-h-[30px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
                        >
                          {copiedEmail === stu.email ? (
                            <Check className="h-3 w-3 text-emerald-700" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>{tr('Mẫu Zalo', 'Zalo')}</span>
                        </button>
                        <button
                          type="button"
                          data-testid={`teacher-tuition-report-${stu.email}`}
                          onClick={() => {
                            setReportingEmail(isReporting ? null : stu.email);
                            setReportNote(tr('Phụ huynh đã gửi ảnh chuyển khoản qua Zalo.', 'Parent sent receipt via Zalo.'));
                          }}
                          className="inline-flex min-h-[36px] sm:min-h-[30px] items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-900 hover:bg-sky-100"
                        >
                          <span>{tr('Báo Quản lý', 'Report Paid')}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {isReporting && (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-200 bg-sky-50/70 p-2">
                      <input
                        type="text"
                        value={reportNote}
                        onChange={(e) => setReportNote(e.target.value)}
                        className="min-w-[180px] flex-1 rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-base sm:text-xs"
                      />
                      <button
                        type="button"
                        disabled={reportMutation.isPending}
                        onClick={() => reportMutation.mutate({ studentEmail: stu.email, note: reportNote })}
                        className="min-h-[36px] sm:min-h-[30px] rounded-lg bg-sky-700 px-3 py-1 text-[11px] font-bold text-white hover:bg-sky-800"
                      >
                        {tr('Gửi Quản lý', 'Send to Admin')}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {(() => {
          const actionableStudents = Array.isArray(rollup.students)
            ? rollup.students.filter(
                (stu) =>
                  !stu.transferClaimedAt &&
                  (stu.effectiveStatus === 'overdue' ||
                    stu.effectiveStatus === 'due_today' ||
                    stu.effectiveStatus === 'due_soon' ||
                    stu.effectiveStatus === 'partial')
              )
            : [];
          const actionableCount = Array.isArray(rollup.students) && rollup.students.length > 0
            ? actionableStudents.length
            : Number(rollup.overdueCount || 0) + Number(rollup.dueSoonCount || 0) + Number(rollup.partialCount || 0);
          return (
            <div className="flex items-center justify-between gap-2 border-t border-stone-200 bg-stone-50 px-4 py-3 text-xs">
              <button
                type="button"
                data-testid="teacher-tuition-remind-all-btn"
                disabled={remindMutation.isPending || rollup.markedFullyPaid || actionableCount === 0}
                onClick={() => remindMutation.mutate({})}
                className="inline-flex min-h-[36px] sm:min-h-[30px] items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-1.5 font-bold text-white hover:bg-amber-700 disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{tr('Nhắc tất cả HS đến hạn', 'Remind All Due')}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[36px] sm:min-h-[30px] rounded-xl border border-stone-300 bg-white px-3 py-1.5 font-bold text-stone-700 hover:bg-stone-100"
              >
                {tr('Đóng', 'Close')}
              </button>
            </div>
          );
        })()}
      </div>
    </div>
  );
};
