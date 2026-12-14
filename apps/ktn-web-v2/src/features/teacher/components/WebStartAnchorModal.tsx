import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck2, Check, Loader2, X } from 'lucide-react';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useUiStore } from '@/stores/useUiStore';
import { useI18n } from '@/i18n';
import { CalendarDatePicker } from '@/components/ui/CalendarDatePicker';
import {
  DEFAULT_WEB_ATTENDANCE_START_DATE,
  formatVnDateShort,
  previewAnchorSessionDates,
} from '../utils/scheduleCalendarUtils';
import type { ClassScheduleConfig } from '@/types/ktn.types';

export interface WebStartAnchorModalProps {
  open: boolean;
  classCode: string;
  className?: string;
  scheduleConfig?: ClassScheduleConfig | null;
  initialSessionNum?: number;
  initialDate?: string;
  lastUpdatedByName?: string | null;
  lastUpdatedAt?: string | null;
  onClose: () => void;
  onSaved?: (result: { sessionNum: number; webStartDate: string }) => void;
}

export const WebStartAnchorModal: React.FC<WebStartAnchorModalProps> = ({
  open,
  classCode,
  className,
  scheduleConfig,
  initialSessionNum = 1,
  initialDate = '',
  lastUpdatedByName,
  lastUpdatedAt,
  onClose,
  onSaved,
}) => {
  const { tr } = useI18n();
  const queryClient = useQueryClient();
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);

  const [sessionNumInput, setSessionNumInput] = useState<string>('1');
  const [startDateInput, setStartDateInput] = useState<string>(DEFAULT_WEB_ATTENDANCE_START_DATE);
  const [errorMsg, setErrorMsg] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    setSessionNumInput(String(Math.max(1, Math.floor(Number(initialSessionNum) || 1))));
    setStartDateInput(
      /^\d{4}-\d{2}-\d{2}$/.test(initialDate) ? initialDate : DEFAULT_WEB_ATTENDANCE_START_DATE
    );
    setErrorMsg('');
  }, [open, classCode, initialSessionNum, initialDate]);

  const previewItems = useMemo(() => {
    const parsedNum = Math.floor(Number(sessionNumInput));
    return previewAnchorSessionDates(
      scheduleConfig,
      startDateInput,
      Number.isInteger(parsedNum) && parsedNum >= 1 ? parsedNum : 1,
      3
    );
  }, [scheduleConfig, startDateInput, sessionNumInput]);

  const mutation = useMutation({
    mutationFn: async (vars: { sessionNum: number; webStartDate: string }) => {
      if (isDemoMode) {
        return {
          ok: true,
          classCode,
          action: 'set_web_start_anchor',
          sessionNum: vars.sessionNum,
          currentLesson: vars.sessionNum,
          webStartDate: vars.webStartDate,
          webStartSessionNum: vars.sessionNum,
        };
      }
      return ktnApi.recordTeacherSessionAction({
        classCode,
        sessionNum: vars.sessionNum,
        action: 'set_web_start_anchor',
        webStartDate: vars.webStartDate,
      });
    },
    onSuccess: (_res, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-pending-completions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-calendar-sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-class-sheet', classCode] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-class-sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-monthly-attendance-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
      addToast({
        title: tr(
          `Đã đặt mốc lớp ${classCode}: từ Buổi ${vars.sessionNum} (${formatVnDateShort(vars.webStartDate)})`,
          `Web start set for ${classCode}: Session ${vars.sessionNum} from ${formatVnDateShort(vars.webStartDate)}`
        ),
        variant: 'success',
      });
      onSaved?.(vars);
      onClose();
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr('Chưa lưu được mốc nhận web.', 'Could not save web start anchor.')
      );
    },
  });

  if (!open || !classCode) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedNum = Math.floor(Number(sessionNumInput));
    if (!Number.isInteger(parsedNum) || parsedNum < 1) {
      setErrorMsg(tr('Vui lòng nhập số buổi hợp lệ (từ 1 trở lên).', 'Enter a valid session number (>= 1).'));
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDateInput)) {
      setErrorMsg(tr('Vui lòng chọn ngày bắt đầu hợp lệ.', 'Choose a valid start date.'));
      return;
    }
    setErrorMsg('');
    mutation.mutate({ sessionNum: parsedNum, webStartDate: startDateInput });
  };

  return (
    <div
      data-testid="web-start-anchor-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !mutation.isPending) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3"
    >
      <div
        role="dialog"
        aria-modal="true"
        data-testid="web-start-anchor-modal"
        className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-4 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2 border-b border-stone-100 pb-3">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-800">
              <CalendarCheck2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-extrabold text-stone-900">
                {tr(`Đặt mốc nhận web · ${classCode}`, `Set web start · ${classCode}`)}
              </h2>
              {className && (
                <p className="text-[11px] font-medium text-stone-500">{className}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={mutation.isPending}
            aria-label={tr('Đóng', 'Close')}
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-3 space-y-3">
          <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs leading-relaxed text-stone-700">
            {tr(
              'Hệ thống tính chấm công từ 10/12/2026 (trước ngày này đã chấm Excel). Số buổi chỉ là tên gọi nối tiếp theo lịch từ ngày bạn chọn.',
              'Web tracking starts from 10/12/2026 (Excel was used earlier). Session # is simply the sequential label starting from your selected date.'
            )}
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="web-start-date-input-trigger"
                className="mb-1 block text-xs font-bold text-stone-800"
              >
                {tr('Tính từ ngày (DD/MM/YYYY)', 'Effective from date')}
              </label>
              <CalendarDatePicker
                testId="web-start-date-input"
                ariaLabel={tr('Tính từ ngày mốc nhận web', 'Effective from date')}
                value={startDateInput}
                disabled={mutation.isPending}
                onChange={(d) => {
                  setStartDateInput(d);
                  if (errorMsg) setErrorMsg('');
                }}
              />
            </div>

            <div>
              <label
                htmlFor="web-start-session-input"
                className="mb-1 block text-xs font-bold text-stone-800"
              >
                {tr('Tên buổi đầu tiên', 'Starting session #')}
              </label>
              <input
                id="web-start-session-input"
                data-testid="web-start-session-input"
                type="number"
                min="1"
                value={sessionNumInput}
                onChange={(e) => {
                  setSessionNumInput(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                disabled={mutation.isPending}
                className="min-h-[36px] w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-bold text-stone-900 focus:border-red-700 focus:outline-none"
              />
            </div>
          </div>

          {previewItems.length > 0 && (
            <p
              data-testid="web-start-anchor-preview"
              className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-700"
            >
              {tr('Lịch nối tiếp:', 'Sequential labels:')}{' '}
              {previewItems
                .map((p) => `${formatVnDateShort(p.dateStr)} (Buổi ${p.sessionNum})`)
                .join(' → ')}
            </p>
          )}

          {lastUpdatedByName && (
            <p className="text-[11px] text-stone-500">
              {tr('Cập nhật gần nhất bởi:', 'Last updated by:')} <span className="font-semibold text-stone-700">{lastUpdatedByName}</span>
              {lastUpdatedAt
                ? ` · ${(() => {
                    const parsed = new Date(lastUpdatedAt);
                    if (Number.isNaN(parsed.getTime())) {
                      return formatVnDateShort(lastUpdatedAt.slice(0, 10));
                    }
                    const vnYmd = new Intl.DateTimeFormat('en-CA', {
                      timeZone: 'Asia/Ho_Chi_Minh',
                      year: 'numeric',
                      month: '2-digit',
                      day: '2-digit',
                    }).format(parsed);
                    return formatVnDateShort(vnYmd);
                  })()}`
                : ''}
            </p>
          )}

          {errorMsg && (
            <p
              role="alert"
              data-testid="web-start-anchor-error"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"
            >
              {errorMsg}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-stone-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              disabled={mutation.isPending}
              className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50"
            >
              {tr('Hủy', 'Cancel')}
            </button>
            <button
              type="submit"
              data-testid="web-start-anchor-submit-btn"
              disabled={mutation.isPending}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-extrabold text-white shadow-2xs hover:bg-red-900 disabled:opacity-60"
            >
              {mutation.isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{tr('Đang lưu...', 'Saving...')}</span>
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>{tr('Lưu mốc', 'Save web start')}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
