import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  X,
} from 'lucide-react';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { useI18n } from '@/i18n';
import { formatVnDateShort } from '../utils/scheduleCalendarUtils';
import {
  TeacherCompletionProofModal,
  type CompletionProofSessionTarget,
} from './TeacherCompletionProofModal';
import type {
  KtnPendingCompletionSession,
  KtnPendingCompletionsResponse,
} from '@/types/ktn.types';

const DISMISS_COUNTDOWN_SEC = 3;

interface DismissingItem {
  itemKey: string;
  item: KtnPendingCompletionSession;
  remainingSec: number;
}

export interface TeacherCompletionAlertBannerProps {
  classCodeFilter?: string;
  variant?: 'banner' | 'strip';
  onOpenClassSession?: (classCode: string, sessionNum: number) => void;
}

export const TeacherCompletionAlertBanner: React.FC<TeacherCompletionAlertBannerProps> = ({
  classCodeFilter,
  variant = 'banner',
  onOpenClassSession,
}) => {
  const { tr } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);

  const [expandedAll, setExpandedAll] = useState(false);
  const [postponeKey, setPostponeKey] = useState<string | null>(null);
  const [postponeReason, setPostponeReason] = useState('');
  const [makeupDate, setMakeupDate] = useState('');
  const [makeupTime, setMakeupTime] = useState('');
  const [postponeError, setPostponeError] = useState('');
  const [dismissingItems, setDismissingItems] = useState<DismissingItem[]>([]);
  const [proofModalItem, setProofModalItem] = useState<KtnPendingCompletionSession | null>(null);

  useEffect(() => {
    if (dismissingItems.length === 0) return;
    const timer = window.setInterval(() => {
      setDismissingItems((prev) =>
        prev
          .map((entry) => ({ ...entry, remainingSec: entry.remainingSec - 1 }))
          .filter((entry) => entry.remainingSec > 0)
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [dismissingItems.length]);

  const pendingQuery = useQuery<KtnPendingCompletionsResponse | null>({
    queryKey: ['ktn-teacher-pending-completions', user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getTeacherPendingCompletions !== 'function') {
        return null;
      }
      try {
        return await ktnApi.getTeacherPendingCompletions();
      } catch {
        return null;
      }
    },
    enabled:
      (Boolean(user) || isDemoMode) &&
      (user?.role === 'teacher' || user?.role === 'admin' || isDemoMode),
    staleTime: 30_000,
    retry: false,
  });

  const actionMutation = useMutation({
    mutationFn: async (vars: {
      classCode: string;
      sessionNum: number;
      action: 'taught' | 'postponed';
      sessionDate: string;
      postponeReason?: string;
      makeupDate?: string;
      makeupTime?: string;
      proofImageUrl?: string;
      recordingUrl?: string;
      assignmentId?: string;
    }) => {
      if (vars.action === 'taught' && vars.assignmentId) {
        return ktnApi.completeTeachingAssignment({
          assignmentId: vars.assignmentId,
          proofImageUrl: vars.proofImageUrl,
          recordingUrl: vars.recordingUrl,
        });
      }
      return ktnApi.recordTeacherSessionAction(vars);
    },
    onSuccess: (_res, vars) => {
      setProofModalItem(null);
      setPostponeKey(null);
      setPostponeReason('');
      setMakeupDate('');
      setMakeupTime('');
      setPostponeError('');
      if (vars.action === 'taught') {
        const itemKey = `${vars.classCode}|${vars.sessionDate}|${vars.sessionNum}`;
        const existingItem = (pendingQuery.data?.items || []).find(
          (it) => `${it.classCode}|${it.sessionDate}|${it.sessionNum}` === itemKey
        );
        const snapshot: KtnPendingCompletionSession = existingItem || {
          classCode: vars.classCode,
          className: vars.classCode,
          sessionNum: vars.sessionNum,
          sessionDate: vars.sessionDate,
          startTime: '',
          endTime: '',
          endEpochMs: 0,
          teacherEmail: user?.email || '',
          teacherName: user?.name || '',
          status: 'uncompleted_excluded',
          hoursOverdue: 0,
        };
        setDismissingItems((prev) => [
          ...prev.filter((d) => d.itemKey !== itemKey),
          { itemKey, item: snapshot, remainingSec: DISMISS_COUNTDOWN_SEC },
        ]);
      } else {
        addToast({
          title: tr(
            `Đã hoãn buổi ${formatVnDateShort(vars.sessionDate)} (${vars.classCode})`,
            `Postponed session on ${formatVnDateShort(vars.sessionDate)} (${vars.classCode})`
          ),
          variant: 'success',
        });
      }
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-pending-completions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-teaching-assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-classes'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-calendar-sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-class-sheet'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-class-sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teaching-assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['chat-messages'] });
      void queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
    },
    onError: (err) => {
      addToast({
        title: tr('Không lưu được trạng thái buổi dạy', 'Could not update session status'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const data = pendingQuery.data;
  const scopedItems = useMemo<KtnPendingCompletionSession[]>(() => {
    const raw = Array.isArray(data?.items) ? data.items : [];
    if (!classCodeFilter) return raw;
    const upper = classCodeFilter.trim().toUpperCase();
    return raw.filter((item) => String(item.classCode || '').trim().toUpperCase() === upper);
  }, [data?.items, classCodeFilter]);

  const dismissingKeySet = useMemo(
    () => new Set(dismissingItems.map((d) => d.itemKey)),
    [dismissingItems]
  );

  const activePendingItems = useMemo(
    () =>
      scopedItems.filter(
        (item) => !dismissingKeySet.has(`${item.classCode}|${item.sessionDate}|${item.sessionNum}`)
      ),
    [scopedItems, dismissingKeySet]
  );

  const showCutoffNotice = Boolean(data?.isNearMonthEnd && data?.cutoffNotice);
  if (
    !data ||
    (activePendingItems.length === 0 && dismissingItems.length === 0 && !showCutoffNotice)
  ) {
    return null;
  }

  if (activePendingItems.length === 0 && dismissingItems.length === 0 && showCutoffNotice) {
    const hasOtherClassPending = Boolean(classCodeFilter) && (data.items?.length || 0) > 0;
    const noticeText = hasOtherClassPending
      ? tr(
          `Lớp ${classCodeFilter} đã chấm công đủ.`,
          `${classCodeFilter} is up to date.`
        )
      : data.cutoffNotice;
    return (
      <div
        data-testid="teacher-completion-cutoff-ok-notice"
        className={`flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-2.5 text-xs text-emerald-950 shadow-2xs ${
          variant === 'strip' ? 'rounded-xl px-3 py-2' : ''
        }`}
      >
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
        <p className="min-w-0 flex-1 font-medium leading-relaxed">{noticeText}</p>
      </div>
    );
  }

  const visibleItems = expandedAll ? activePendingItems : activePendingItems.slice(0, 2);
  const hiddenCount = Math.max(0, activePendingItems.length - visibleItems.length);
  const isStrip = variant === 'strip';
  const isAllDismissing = activePendingItems.length === 0 && dismissingItems.length > 0;
  const maxRemainingSec = dismissingItems.reduce(
    (max, d) => Math.max(max, d.remainingSec),
    0
  );

  const openPostponeForm = (item: KtnPendingCompletionSession) => {
    const key = `${item.classCode}|${item.sessionDate}|${item.sessionNum}`;
    if (postponeKey === key) {
      setPostponeKey(null);
      setPostponeError('');
      return;
    }
    setPostponeKey(key);
    setPostponeReason('');
    setMakeupDate('');
    setMakeupTime('');
    setPostponeError('');
  };

  const handleOpenClass = (item: KtnPendingCompletionSession) => {
    if (onOpenClassSession) {
      onOpenClassSession(item.classCode, item.sessionNum);
      return;
    }
    navigate(`/teacher?class=${encodeURIComponent(item.classCode)}&session=${item.sessionNum}`);
  };

  return (
    <section
      data-testid="teacher-completion-alert-banner"
      aria-label={tr('Nhắc xác nhận hoàn thành buổi dạy', 'Pending teaching completion alert')}
      className={`rounded-xl border px-3.5 py-2.5 transition-colors ${
        isAllDismissing
          ? 'border-emerald-200 bg-emerald-50/80'
          : 'border-amber-200 bg-amber-50/70'
      }`}
    >
      <div className="flex items-start gap-2">
        {isAllDismissing ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
        ) : (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h2 className="font-display text-sm font-extrabold text-stone-900">
                {isAllDismissing
                  ? tr('Đã chấm công xong', 'All caught up')
                  : isStrip && classCodeFilter
                  ? tr(
                      `Lớp ${classCodeFilter} · ${activePendingItems.length} buổi chưa chấm công`,
                      `${classCodeFilter} · ${activePendingItems.length} unconfirmed`
                    )
                  : tr(
                      `${activePendingItems.length} buổi chưa chấm công`,
                      `${activePendingItems.length} unconfirmed`
                    )}
              </h2>
              {!isAllDismissing && (
                <p className="text-xs text-stone-600">
                  {tr(
                    'Chỉ buổi bấm Đã dạy mới tính công.',
                    'Only sessions marked Taught are counted.'
                  )}
                </p>
              )}
            </div>
            {isAllDismissing && (
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                <span>
                  {tr(`Tự tắt sau ${maxRemainingSec}s`, `Closing in ${maxRemainingSec}s`)}
                </span>
                <button
                  type="button"
                  onClick={() => setDismissingItems([])}
                  aria-label={tr('Đóng ngay', 'Dismiss now')}
                  className="rounded p-0.5 text-emerald-700 hover:bg-emerald-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
          {!isAllDismissing && showCutoffNotice && (
            <p
              data-testid="teacher-completion-cutoff-notice"
              className="mt-0.5 text-[11px] font-semibold text-rose-800"
            >
              {data.cutoffNotice}
            </p>
          )}
        </div>
      </div>

      <div className={`mt-2 divide-y ${isAllDismissing ? 'divide-emerald-200/60' : 'divide-amber-200/60'}`}>
        {dismissingItems.map((d) => {
          const pct = Math.max(0, Math.min(100, (d.remainingSec / DISMISS_COUNTDOWN_SEC) * 100));
          return (
            <div
              key={`dismissing-${d.itemKey}`}
              data-testid={`pending-completion-countdown-${d.item.classCode}-${d.item.sessionDate}`}
              className="space-y-1.5 rounded-lg bg-emerald-50/90 px-2 py-1.5"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex min-w-0 items-center gap-1.5 font-semibold text-emerald-900">
                  <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                  <span className="truncate">
                    {tr(
                      `Đã chấm công · ${d.item.classCode} · B${d.item.sessionNum}`,
                      `Marked taught · ${d.item.classCode} · S${d.item.sessionNum}`
                    )}
                  </span>
                </span>
                <div className="flex shrink-0 items-center gap-1.5 text-[11px] font-bold text-emerald-800">
                  {!isAllDismissing && (
                    <span>
                      {tr(`Tự tắt sau ${d.remainingSec}s`, `Closing in ${d.remainingSec}s`)}
                    </span>
                  )}
                  <button
                    type="button"
                    data-testid={`pending-completion-dismiss-${d.item.classCode}-${d.item.sessionDate}`}
                    onClick={() =>
                      setDismissingItems((prev) =>
                        prev.filter((entry) => entry.itemKey !== d.itemKey)
                      )
                    }
                    aria-label={tr('Đóng ngay', 'Dismiss now')}
                    className="rounded p-0.5 text-emerald-700 hover:bg-emerald-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div className="h-0.5 w-full overflow-hidden rounded-full bg-emerald-200">
                <div
                  className="h-full bg-emerald-600 transition-all duration-700"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}

        {visibleItems.map((item) => {
          const itemKey = `${item.classCode}|${item.sessionDate}|${item.sessionNum}`;
          const isPostponeOpen = postponeKey === itemKey;
          const shortDate = formatVnDateShort(item.sessionDate).slice(0, 5);
          return (
            <div
              key={itemKey}
              data-testid={`pending-completion-item-${item.classCode}-${item.sessionDate}`}
              className="py-2 first:pt-1 last:pb-0.5"
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  data-testid={`pending-open-class-${item.classCode}-${item.sessionDate}`}
                  onClick={() => handleOpenClass(item)}
                  className="min-w-0 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-left text-xs text-stone-700 hover:text-red-900 hover:underline"
                >
                  <span className="font-display font-extrabold text-stone-900">
                    {item.classCode}
                  </span>
                  <span className="font-semibold text-stone-700">
                    · B{item.sessionNum}
                  </span>
                  <span className="text-stone-500">
                    · {shortDate} {item.startTime}
                  </span>
                  {item.assignmentType === 'substitute' && (
                    <span className="rounded bg-sky-100 px-1.5 py-0 text-[10px] font-bold text-sky-800">
                      {tr('Dạy thay', 'Sub')}
                    </span>
                  )}
                  {item.assignmentType === 'trial' && (
                    <span className="rounded bg-violet-100 px-1.5 py-0 text-[10px] font-bold text-violet-800">
                      {tr('Dạy thử', 'Trial')}
                    </span>
                  )}
                  {item.isMakeup && (
                    <span className="rounded bg-amber-100 px-1 py-0 text-[10px] font-bold text-amber-900">
                      {tr('Bù', 'Makeup')}
                    </span>
                  )}
                </button>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    data-testid={`pending-confirm-taught-${item.classCode}-${item.sessionDate}`}
                    disabled={actionMutation.isPending}
                    onClick={() => setProofModalItem(item)}
                    className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
                  >
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span>{tr('Đã dạy', 'Taught')}</span>
                  </button>

                  {!item.assignmentId && (
                    <button
                      type="button"
                      data-testid={`pending-postpone-toggle-${item.classCode}-${item.sessionDate}`}
                      disabled={actionMutation.isPending}
                      onClick={() => openPostponeForm(item)}
                      className={`inline-flex min-h-[36px] items-center justify-center rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                        isPostponeOpen
                          ? 'bg-amber-200/80 text-amber-950'
                          : 'text-stone-600 hover:bg-amber-100'
                      }`}
                    >
                      <span>{tr('Hoãn', 'Postpone')}</span>
                    </button>
                  )}
                </div>
              </div>

              {isPostponeOpen && (
                <div
                  data-testid={`pending-postpone-form-${item.classCode}-${item.sessionDate}`}
                  className="mt-2 space-y-2 border-t border-amber-200/60 pt-2"
                >
                  <input
                    type="text"
                    data-testid={`pending-postpone-reason-${item.classCode}-${item.sessionDate}`}
                    value={postponeReason}
                    onChange={(e) => {
                      setPostponeReason(e.target.value);
                      if (postponeError) setPostponeError('');
                    }}
                    placeholder={tr(
                      'Lý do hoãn (bắt buộc)...',
                      'Postpone reason (required)...'
                    )}
                    className="min-w-0 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs text-stone-900 focus:border-amber-600 focus:outline-none"
                  />
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    <input
                      type="date"
                      aria-label={tr('Ngày học bù (tùy chọn)', 'Makeup date (optional)')}
                      value={makeupDate}
                      onChange={(e) => setMakeupDate(e.target.value)}
                      className="min-w-0 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                    />
                    <input
                      type="time"
                      aria-label={tr('Giờ học bù (tùy chọn)', 'Makeup time (optional)')}
                      value={makeupTime}
                      onChange={(e) => setMakeupTime(e.target.value)}
                      className="min-w-0 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                    />
                  </div>
                  {postponeError && (
                    <p
                      role="alert"
                      data-testid={`pending-postpone-error-${item.classCode}-${item.sessionDate}`}
                      className="text-[11px] font-semibold text-red-700"
                    >
                      {postponeError}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setPostponeKey(null);
                        setPostponeError('');
                      }}
                      className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-stone-200 bg-white px-3 py-1 text-xs font-bold text-stone-600 hover:bg-stone-50"
                    >
                      {tr('Hủy', 'Cancel')}
                    </button>
                    <button
                      type="button"
                      data-testid={`pending-confirm-postpone-${item.classCode}-${item.sessionDate}`}
                      disabled={actionMutation.isPending}
                      onClick={() => {
                        const reason = postponeReason.trim();
                        if (!reason) {
                          setPostponeError(
                            tr('Vui lòng nhập lý do hoãn.', 'Please enter a reason.')
                          );
                          return;
                        }
                        actionMutation.mutate({
                          classCode: item.classCode,
                          sessionNum: item.sessionNum,
                          action: 'postponed',
                          sessionDate: item.sessionDate,
                          postponeReason: reason,
                          makeupDate: makeupDate || undefined,
                          makeupTime: makeupTime || undefined,
                        });
                      }}
                      className="inline-flex min-h-[36px] items-center justify-center rounded-lg bg-amber-600 px-3.5 py-1 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60"
                    >
                      {tr('Xác nhận hoãn', 'Confirm postpone')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {activePendingItems.length > 2 && (
        <div className="mt-1.5 flex justify-end">
          <button
            type="button"
            data-testid="pending-completions-toggle-all-btn"
            onClick={() => setExpandedAll((prev) => !prev)}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-amber-900 hover:bg-amber-100"
          >
            {expandedAll ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span>{tr('Thu gọn', 'Show less')}</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>
                  {tr(`+${hiddenCount} buổi nữa`, `+${hiddenCount} more`)}
                </span>
              </>
            )}
          </button>
        </div>
      )}

      <TeacherCompletionProofModal
        open={Boolean(proofModalItem)}
        target={
          proofModalItem
            ? ({
                title: proofModalItem.trialStudentName
                  ? `${proofModalItem.classCode} · ${tr('HS:', 'Student:')} ${proofModalItem.trialStudentName}`
                  : `${proofModalItem.classCode} — ${tr('Buổi', 'Session')} ${proofModalItem.sessionNum}`,
                subtitle: `${formatVnDateShort(proofModalItem.sessionDate)} · ${proofModalItem.startTime || ''}${
                  proofModalItem.originalTeacherName
                    ? ` · ${tr('Thay cô', 'Sub for')} ${proofModalItem.originalTeacherName}`
                    : ''
                }`,
                classCode: proofModalItem.classCode,
                sessionNum: proofModalItem.sessionNum,
                assignmentId: proofModalItem.assignmentId,
                badgeLabel:
                  proofModalItem.assignmentType === 'substitute'
                    ? tr('Dạy thay', 'Substitute')
                    : proofModalItem.assignmentType === 'trial'
                    ? tr('Dạy thử', 'Trial')
                    : tr('Chính khóa', 'Regular'),
                badgeTone:
                  proofModalItem.assignmentType === 'substitute'
                    ? 'sky'
                    : proofModalItem.assignmentType === 'trial'
                    ? 'violet'
                    : 'slate',
              } satisfies CompletionProofSessionTarget)
            : null
        }
        onClose={() => setProofModalItem(null)}
        onSubmit={async ({ proofImageUrl, recordingUrl }) => {
          if (!proofModalItem) return;
          await actionMutation.mutateAsync({
            classCode: proofModalItem.classCode,
            sessionNum: proofModalItem.sessionNum,
            action: 'taught',
            sessionDate: proofModalItem.sessionDate,
            proofImageUrl,
            recordingUrl: recordingUrl || undefined,
            assignmentId: proofModalItem.assignmentId,
          });
        }}
      />
    </section>
  );
};
