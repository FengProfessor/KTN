import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  CreditCard,
  MessageSquare,
  Phone,
  RefreshCw,
  X,
} from 'lucide-react';
import { ktnApi } from '@/services/api/ktnApiClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { useI18n } from '@/i18n';
import type { KtnStudentSelfTuitionItem } from '@/types/ktn.types';
import { formatTuitionVnd, getStudentTuitionBadgeMeta } from './tuitionUtils';

const SNOOZE_KEY = 'ktn_tuition_overlay_snoozed_v1';

function getSnoozeStorageKey(email?: string | null): string {
  const norm = String(email || '').trim().toLowerCase();
  return norm ? `${SNOOZE_KEY}:${norm}` : SNOOZE_KEY;
}

function readSnoozedFlag(email?: string | null): boolean {
  try {
    return (
      typeof sessionStorage !== 'undefined' &&
      sessionStorage.getItem(getSnoozeStorageKey(email)) === '1'
    );
  } catch {
    return false;
  }
}

export const StudentTuitionReminderOverlay: React.FC<{ suppressed?: boolean }> = ({
  suppressed = false,
}) => {
  const { lang, tr } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);

  const isStudent = user?.role === 'student' && Boolean(user?.email);
  const [snoozed, setSnoozed] = useState<boolean>(() => readSnoozedFlag(user?.email));

  useEffect(() => {
    setSnoozed(readSnoozedFlag(user?.email));
  }, [user?.email]);

  const [manualOpen, setManualOpen] = useState<boolean>(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [transferNotes, setTransferNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    const tuitionParam = searchParams.get('tuition');
    if ((tuitionParam === 'open' || tuitionParam === '1') && isStudent) {
      setManualOpen(true);
    }
  }, [searchParams, isStudent]);

  const tuitionQuery = useQuery({
    queryKey: ['ktn-student-my-tuition', user?.email],
    queryFn: async () => {
      if (typeof ktnApi?.getMyTuition !== 'function') return null;
      return ktnApi.getMyTuition();
    },
    enabled: isStudent && !isDemoMode,
    staleTime: 60_000,
    retry: false,
  });

  const claimMutation = useMutation({
    mutationFn: async (vars: { classCode: string; note?: string }) =>
      ktnApi.claimMyTuitionTransfer(vars),
    onSuccess: (_res, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['ktn-student-my-tuition'] });
      addToast({
        title: tr(`Đã báo Quản lý xác nhận chuyển khoản lớp ${vars.classCode}`, 'Notified Admin of transfer'),
        variant: 'success',
      });
    },
    onError: (err) => {
      addToast({
        title: tr('Không gửi được thông báo chuyển khoản', 'Failed to submit transfer notice'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const data = tuitionQuery.data;
  const overlayItems = data?.overlayItems || [];
  const bannerItems = data?.bannerItems || [];
  const allItems = data?.allItems || [];
  const lockedOverlayItems = useMemo(
    () => overlayItems.filter((item) => Boolean(item.strictLock)),
    [overlayItems]
  );
  const lockedClassCodesSet = useMemo(
    () =>
      new Set(
        lockedOverlayItems
          .map((item) => String(item.classCode || '').trim().toUpperCase())
          .filter(Boolean)
      ),
    [lockedOverlayItems]
  );
  const unlockedClasses = useMemo(() => {
    const byCode = new Map<string, string>();
    for (const item of allItems) {
      const code = String(item.classCode || '').trim().toUpperCase();
      if (!code || lockedClassCodesSet.has(code) || item.strictLock) continue;
      if (!byCode.has(code)) byCode.set(code, item.className || code);
    }
    if (Array.isArray(user?.enrolledClasses)) {
      for (const raw of user.enrolledClasses) {
        const code = String(raw || '').trim().toUpperCase();
        if (!code || lockedClassCodesSet.has(code)) continue;
        if (!byCode.has(code)) byCode.set(code, code);
      }
    }
    return Array.from(byCode.entries()).map(([code, name]) => ({ code, name }));
  }, [allItems, lockedClassCodesSet, user?.enrolledClasses]);

  const rawStrictLock = Boolean(data?.strictLock || lockedOverlayItems.length > 0);
  const isLearningRoute = location.pathname.startsWith('/learning');
  const isClassroomsRoute = location.pathname.startsWith('/classrooms');
  const activeRouteClassCode = String(searchParams.get('class') || '').trim().toUpperCase();
  const hasActiveOnlineCourses = Boolean(
    user?.hasOnlineCourses &&
      Array.isArray(user?.onlineCourses) &&
      user.onlineCourses.some((c) => c && !c.isExpired)
  );
  const [selectedChatClassCode, setSelectedChatClassCode] = useState<string>('');
  const strictLockForCurrentRoute = useMemo(() => {
    if (!rawStrictLock) return false;
    if (isClassroomsRoute) {
      if (activeRouteClassCode) {
        return lockedClassCodesSet.has(activeRouteClassCode);
      }
      return lockedOverlayItems.length > 0 && unlockedClasses.length === 0;
    }
    if (isLearningRoute) {
      return !hasActiveOnlineCourses && lockedOverlayItems.length > 0;
    }
    return false;
  }, [
    rawStrictLock,
    isClassroomsRoute,
    isLearningRoute,
    activeRouteClassCode,
    lockedClassCodesSet,
    lockedOverlayItems,
    unlockedClasses.length,
    hasActiveOnlineCourses,
  ]);

  const activeModalItems: KtnStudentSelfTuitionItem[] = useMemo(() => {
    if (strictLockForCurrentRoute && lockedOverlayItems.length > 0) {
      if (isClassroomsRoute && activeRouteClassCode) {
        const matched = lockedOverlayItems.filter(
          (item) => String(item.classCode || '').trim().toUpperCase() === activeRouteClassCode
        );
        return matched.length > 0 ? matched : lockedOverlayItems;
      }
      return lockedOverlayItems;
    }
    if (manualOpen) {
      if (bannerItems.length > 0) return bannerItems;
      if (allItems.length > 0) return allItems;
      if (overlayItems.length > 0) return overlayItems;
    }
    if (overlayItems.length > 0 && (!snoozed || strictLockForCurrentRoute)) {
      return overlayItems;
    }
    return [];
  }, [manualOpen, bannerItems, allItems, overlayItems, lockedOverlayItems, snoozed, strictLockForCurrentRoute, isClassroomsRoute, activeRouteClassCode]);

  if (suppressed || isDemoMode || !isStudent || !data || !data.ok) return null;

  const canDismissModal = !strictLockForCurrentRoute;
  const showBanner = bannerItems.length > 0 && activeModalItems.length === 0;
  const primaryBanner = bannerItems[0];

  const closeManualOrSnooze = () => {
    if (!canDismissModal) return;
    setManualOpen(false);
    setSnoozed(true);
    try {
      sessionStorage.setItem(getSnoozeStorageKey(user?.email), '1');
    } catch {
      // ignore storage errors
    }
    if (searchParams.get('tuition') === 'open') {
      const next = new URLSearchParams(searchParams);
      next.delete('tuition');
      setSearchParams(next, { replace: true });
    }
  };

  return (
    <>
      {showBanner && primaryBanner && (
        <div
          data-testid="student-tuition-banner"
          className={`mx-auto mt-2 flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs shadow-2xs ${
            primaryBanner.effectiveStatus === 'overdue' || primaryBanner.effectiveStatus === 'due_today'
              ? 'border-rose-300 bg-rose-50 text-rose-950'
              : 'border-amber-300 bg-amber-50 text-amber-950'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            {primaryBanner.effectiveStatus === 'overdue' || primaryBanner.effectiveStatus === 'due_today' ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-700" />
            ) : (
              <Clock className="h-4 w-4 shrink-0 text-amber-700" />
            )}
            <p className="min-w-0 truncate font-semibold">
              {primaryBanner.effectiveStatus === 'overdue'
                ? tr(
                    `Nhắc học phí lớp ${primaryBanner.className}: Đã quá hạn ${Math.abs(primaryBanner.daysUntilDue || 1)} ngày (${formatTuitionVnd(primaryBanner.remainingAmount || primaryBanner.amountDue)}).`,
                    `Tuition overdue for ${primaryBanner.className}`
                  )
                : tr(
                    `Nhắc nhẹ học phí lớp ${primaryBanner.className}: ${
                      primaryBanner.daysUntilDue === 0
                        ? 'Đến hạn hôm nay'
                        : `Còn ${primaryBanner.daysUntilDue} ngày đến hạn`
                    } (${formatTuitionVnd(primaryBanner.remainingAmount || primaryBanner.amountDue)}).`,
                    `Tuition reminder for ${primaryBanner.className}`
                  )}
            </p>
          </div>
          <button
            type="button"
            data-testid="student-tuition-open-modal-btn"
            onClick={() => setManualOpen(true)}
            className="shrink-0 rounded-lg bg-red-800 px-3 py-1 text-[11px] font-bold text-white hover:bg-red-900"
          >
            {tr('Xem thông tin đóng phí', 'View Payment Info')}
          </button>
        </div>
      )}

      {activeModalItems.length > 0 && (
        <div
          data-testid="student-tuition-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={tr('Nhắc nhở hoàn tất học phí để tiếp tục học', 'Tuition Reminder')}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs"
        >
          <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-red-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-red-900 to-red-800 px-4 py-3 text-white">
              <div className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-amber-300" />
                <div>
                  <h2 className="font-display text-sm font-extrabold">
                    {tr('Nhắc nhở hoàn tất học phí lớp học', 'Class Tuition Reminder')}
                  </h2>
                  <p className="text-[11px] text-red-100">
                    {tr('Hoàn tất học phí đúng hạn để bé tiếp tục tham gia đầy đủ lộ trình.', 'Complete tuition to continue learning seamlessly.')}
                  </p>
                </div>
              </div>
              {canDismissModal && (
                <button
                  type="button"
                  onClick={closeManualOrSnooze}
                  aria-label={tr('Đóng', 'Close')}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-xs">
              {activeModalItems.map((item) => {
                const badge = getStudentTuitionBadgeMeta(item.effectiveStatus, item.daysUntilDue);
                const amount = item.remainingAmount || item.amountDue;
                const copyStr = `${item.paymentInfo.bankName} - ${tr('STK', 'Acc')}: ${item.paymentInfo.accountNo} - ${tr('Nội dung', 'Memo')}: ${item.paymentInfo.transferContent} - ${tr('Số tiền', 'Amount')}: ${formatTuitionVnd(amount)}`;

                return (
                  <div
                    key={item.classCode}
                    className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/70 p-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-display text-sm font-extrabold text-stone-900">
                          {item.className} ({item.classCode})
                        </p>
                        <p className="text-[11px] text-stone-600">
                          {item.cycleLabel ? `${item.cycleLabel} · ` : ''}
                          {item.dueDate ? tr(`Hạn đóng: ${item.dueDate}`, `Due: ${item.dueDate}`) : ''}
                        </p>
                      </div>
                      <span className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold ${badge.pillClass}`}>
                        {lang === 'en' ? badge.labelEn : badge.labelVi}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-white px-3 py-2">
                      <span className="font-semibold text-stone-600">
                        {tr('Số tiền cần hoàn tất:', 'Amount due:')}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-display text-base font-extrabold text-red-800">
                          {formatTuitionVnd(amount)}
                        </span>
                        <button
                          type="button"
                          data-testid="tuition-copy-amount-btn"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(String(amount));
                              setCopiedCode(`${item.classCode}:amount`);
                              addToast({ title: tr('Đã chép số tiền chuyển khoản', 'Copied amount'), variant: 'success' });
                            } catch {
                              addToast({ title: tr('Hãy sao chép thủ công', 'Copy manually'), variant: 'warning' });
                            }
                          }}
                          className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-0.5 text-[10.5px] font-bold text-red-900 hover:bg-red-100"
                        >
                          {copiedCode === `${item.classCode}:amount` ? (
                            <Check className="h-3 w-3 text-emerald-700" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>{tr('Chép', 'Copy')}</span>
                        </button>
                      </div>
                    </div>

                    {item.bankNote && (
                      <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-950">
                        {item.bankNote}
                      </p>
                    )}

                    {item.paymentInfo.hasBankAccount && item.paymentInfo.qrUrl ? (
                      <div className="flex flex-col items-center gap-2 rounded-xl border border-stone-200 bg-white p-3 sm:flex-row">
                        <img
                          src={item.paymentInfo.qrUrl}
                          alt="VietQR"
                          className="h-32 w-32 shrink-0 rounded-lg border border-stone-200 object-contain"
                        />
                        <div className="min-w-0 flex-1 space-y-1.5 text-[11px] text-stone-700">
                          <p>
                            {tr('Ngân hàng:', 'Bank:')} <strong>{item.paymentInfo.bankName}</strong>
                          </p>
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <p>
                              {tr('Số tài khoản:', 'Account:')}{' '}
                              <strong className="font-mono">{item.paymentInfo.accountNo}</strong>
                            </p>
                            <button
                              type="button"
                              data-testid="tuition-copy-account-btn"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(item.paymentInfo.accountNo);
                                  setCopiedCode(`${item.classCode}:acc`);
                                  addToast({ title: tr('Đã chép số tài khoản', 'Copied account number'), variant: 'success' });
                                } catch {
                                  addToast({ title: tr('Hãy sao chép thủ công', 'Copy manually'), variant: 'warning' });
                                }
                              }}
                              className="inline-flex min-h-[26px] items-center gap-1 rounded-md border border-stone-200 bg-stone-50 px-2 py-0.5 text-[10.5px] font-bold text-stone-800 hover:bg-stone-100"
                            >
                              {copiedCode === `${item.classCode}:acc` ? (
                                <Check className="h-3 w-3 text-emerald-700" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              <span>{tr('Chép STK', 'Copy')}</span>
                            </button>
                          </div>
                          <p>
                            {tr('Chủ tài khoản:', 'Account name:')} <strong>{item.paymentInfo.accountName}</strong>
                          </p>
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <p className="min-w-0">
                              {tr('Nội dung CK:', 'Memo:')}{' '}
                              <strong className="font-mono text-red-800">{item.paymentInfo.transferContent}</strong>
                            </p>
                            <button
                              type="button"
                              data-testid="tuition-copy-content-btn"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(item.paymentInfo.transferContent);
                                  setCopiedCode(`${item.classCode}:memo`);
                                  addToast({ title: tr('Đã chép nội dung chuyển khoản', 'Copied memo'), variant: 'success' });
                                } catch {
                                  addToast({ title: tr('Hãy sao chép thủ công', 'Copy manually'), variant: 'warning' });
                                }
                              }}
                              className="inline-flex min-h-[26px] items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[10.5px] font-bold text-red-900 hover:bg-red-100"
                            >
                              {copiedCode === `${item.classCode}:memo` ? (
                                <Check className="h-3 w-3 text-emerald-700" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              <span>{tr('Chép nội dung', 'Copy')}</span>
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(copyStr);
                                  setCopiedCode(item.classCode);
                                  addToast({ title: tr('Đã sao chép thông tin chuyển khoản', 'Copied transfer info'), variant: 'success' });
                                } catch {
                                  addToast({ title: tr('Hãy sao chép thủ công', 'Copy manually'), variant: 'warning' });
                                }
                              }}
                              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1 text-[11px] font-bold text-stone-800 hover:bg-stone-100"
                            >
                              {copiedCode === item.classCode ? <Check className="h-3 w-3 text-emerald-700" /> : <Copy className="h-3 w-3" />}
                              <span>{tr('Sao chép thông tin CK', 'Copy Payment Info')}</span>
                            </button>
                            <button
                              type="button"
                              data-testid="tuition-refresh-status-btn"
                              disabled={tuitionQuery.isFetching}
                              onClick={() => void tuitionQuery.refetch()}
                              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                            >
                              <RefreshCw className={`h-3 w-3 ${tuitionQuery.isFetching ? 'animate-spin' : ''}`} />
                              <span>{tr('Kiểm tra thanh toán', 'Check status')}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-amber-200 bg-white p-3 text-[11px] text-stone-700">
                        <p className="font-bold text-stone-900">
                          {tr('Hướng dẫn đóng phí:', 'Payment Instructions:')}
                        </p>
                        <p className="mt-0.5">
                          {tr(
                            `Vui lòng liên hệ Giáo viên lớp hoặc Hotline trung tâm ${item.paymentInfo.hotline} để nhận mã chuyển khoản chính xác (Nội dung: ${item.paymentInfo.transferContent}).`,
                            `Contact class teacher or hotline ${item.paymentInfo.hotline}.`
                          )}
                        </p>
                      </div>
                    )}

                    {item.transferClaimedAt ? (
                      <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-900">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                        <span>
                          {tr('Bạn đã báo đã chuyển khoản — Quản lý đang đối soát và xác nhận.', 'Transfer claim submitted for review.')}
                        </span>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <input
                          type="text"
                          value={transferNotes[item.classCode] || ''}
                          onChange={(e) =>
                            setTransferNotes((prev) => ({ ...prev, [item.classCode]: e.target.value }))
                          }
                          placeholder={tr('Ghi chú chuyển khoản (VD: Đã CK lúc 19h MB Bank)...', 'Optional transfer note...')}
                          className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            data-testid="student-tuition-claim-btn"
                            disabled={claimMutation.isPending}
                            onClick={() =>
                              claimMutation.mutate({
                                classCode: item.classCode,
                                note: transferNotes[item.classCode],
                              })
                            }
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>{tr('Tôi đã chuyển khoản — Báo Quản lý', 'I Paid — Notify Admin')}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              if (canDismissModal) closeManualOrSnooze();
                              navigate(`/chat?room=class:${encodeURIComponent(item.classCode)}`);
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-stone-700 hover:bg-stone-100"
                          >
                            <MessageSquare className="h-3.5 w-3.5 text-red-800" />
                            <span>{tr('Nhắn GV', 'Message Teacher')}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 bg-stone-50 px-4 py-3 text-xs">
              <a
                href={`tel:${(activeModalItems[0]?.paymentInfo?.hotline || '0988974685').replace(/\s+/g, '')}`}
                className="inline-flex items-center gap-1 font-bold text-red-800 hover:underline"
              >
                <Phone className="h-3.5 w-3.5" />
                <span>Hotline: {activeModalItems[0]?.paymentInfo?.hotline || '0988 974 685'}</span>
              </a>

              {canDismissModal ? (
                <button
                  type="button"
                  data-testid="student-tuition-snooze-btn"
                  onClick={closeManualOrSnooze}
                  className="rounded-xl border border-stone-300 bg-white px-3.5 py-1.5 font-bold text-stone-700 hover:bg-stone-100"
                >
                  {tr('Để sau, vào học tiếp', 'Remind later, continue learning')}
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="student-tuition-strict-recheck-btn"
                    onClick={() => void tuitionQuery.refetch()}
                    className="inline-flex items-center gap-1 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-[11px] font-bold text-stone-700 hover:bg-stone-100"
                  >
                    <RefreshCw className={`h-3 w-3 ${tuitionQuery.isFetching ? 'animate-spin' : ''}`} />
                    <span>{tr('Kiểm tra lại', 'Recheck')}</span>
                  </button>
                  {unlockedClasses.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {unlockedClasses.slice(0, 3).map((cls) => (
                        <button
                          key={cls.code}
                          type="button"
                          data-testid={`student-tuition-open-paid-class-${cls.code}`}
                          onClick={() => navigate(`/classrooms?class=${encodeURIComponent(cls.code)}`)}
                          className="rounded-xl bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800"
                        >
                          {tr(`Vào lớp đã đóng học phí: ${cls.code}`, `Open Paid Class: ${cls.code}`)}
                        </button>
                      ))}
                    </div>
                  )}
                  {hasActiveOnlineCourses && !isLearningRoute && (
                    <button
                      type="button"
                      data-testid="student-tuition-switch-video-btn"
                      onClick={() => navigate('/learning')}
                      className="rounded-xl bg-stone-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-stone-800"
                    >
                      {tr('Vào khóa Video còn hạn', 'Open Active Video Courses')}
                    </button>
                  )}
                  {activeModalItems.length > 1 ? (
                    <div className="inline-flex flex-wrap items-center gap-1.5">
                      <select
                        aria-label={tr('Chọn lớp nhắn giáo viên', 'Select class to message teacher')}
                        data-testid="student-tuition-strict-chat-select"
                        value={
                          selectedChatClassCode && activeModalItems.some((i) => i.classCode === selectedChatClassCode)
                            ? selectedChatClassCode
                            : activeModalItems[0]?.classCode || ''
                        }
                        onChange={(e) => setSelectedChatClassCode(e.target.value)}
                        className="rounded-xl border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-stone-800"
                      >
                        {activeModalItems.map((item) => (
                          <option key={item.classCode} value={item.classCode}>
                            {item.classCode}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        data-testid="student-tuition-strict-chat-btn"
                        onClick={() => {
                          const targetCode =
                            selectedChatClassCode && activeModalItems.some((i) => i.classCode === selectedChatClassCode)
                              ? selectedChatClassCode
                              : activeModalItems[0]?.classCode;
                          if (targetCode) navigate(`/chat?room=class:${encodeURIComponent(targetCode)}`);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-bold text-red-800 hover:bg-red-100"
                      >
                        <MessageSquare className="h-3 w-3" />
                        <span>{tr('Nhắn Giáo viên', 'Message Teacher')}</span>
                      </button>
                    </div>
                  ) : activeModalItems[0]?.classCode ? (
                    <button
                      type="button"
                      data-testid="student-tuition-strict-chat-btn"
                      onClick={() => navigate(`/chat?room=class:${encodeURIComponent(activeModalItems[0].classCode)}`)}
                      className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-bold text-red-800 hover:bg-red-100"
                    >
                      <MessageSquare className="h-3 w-3" />
                      <span>{tr('Nhắn Giáo viên', 'Message Teacher')}</span>
                    </button>
                  ) : null}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
