import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  X,
} from 'lucide-react';
import { getServerNowMs, ktnApi, resolveMediaUrl } from '@/services/api/ktnApiClient';
import { getHoChiMinhCalendarDateString } from '@/lib/utils';
import { CompactPaginationBar, paginateItems } from '@/components/ui/CompactPaginationBar';
import { useAuthStore } from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { useI18n } from '@/i18n';
import { formatVnDateShort } from '../utils/scheduleCalendarUtils';
import type {
  KtnMonthlyAttendanceSummaryResponse,
  KtnTeacherSessionAuditItem,
} from '@/types/ktn.types';

export const DEFAULT_VISIBLE_PAYROLL_ROWS = 10;

function shiftMonth(yyyyMm: string, delta: number): string {
  const [y, m] = yyyyMm.split('-').map(Number);
  if (!y || !m) return yyyyMm;
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(yyyyMm: string): string {
  const [y, m] = yyyyMm.split('-');
  return y && m ? `${m}/${y}` : yyyyMm;
}

const VN_WEEKDAYS_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
function getShortWeekdayLabel(ymd: string): string {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return VN_WEEKDAYS_SHORT[dt.getUTCDay()] || '';
}

function formatCompactDdMm(ymd: string): string {
  const full = formatVnDateShort(ymd);
  return full.length >= 5 ? full.slice(0, 5) : full;
}

function sanitizeSingleLineNote(raw?: string | null): string {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .trim();
}

export const TeacherMonthlyPayrollDrawer: React.FC = () => {
  const { tr } = useI18n();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useUiStore((s) => s.isDemoMode);

  const initialMonth = getHoChiMinhCalendarDateString(getServerNowMs()).slice(0, 7);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState<string>(initialMonth);
  const [selectedClass, setSelectedClass] = useState<string>('ALL');
  const [page, setPage] = useState<number>(1);

  const summaryQuery = useQuery<KtnMonthlyAttendanceSummaryResponse | null>({
    queryKey: ['ktn-teacher-monthly-attendance-summary', month, user?.email, isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getTeacherMonthlyAttendanceSummary !== 'function') {
        return {
          ok: true,
          month,
          generatedAt: new Date().toISOString(),
          kpi: {
            totalTeachers: 1,
            totalScheduledPastSessions: 4,
            totalCountedSessions: 4,
            totalUncompletedExcluded: 0,
            totalPostponedExcluded: 0,
            teachersWithMissingConfirmations: 0,
          },
          items: [
            {
              teacherCode: user?.code || 'GV-01',
              teacherEmail: user?.email || '',
              teacherName: user?.name || 'Giáo viên',
              assignedClasses: ['HSK1-01'],
              scheduledTotalCount: 8,
              scheduledPastCount: 4,
              upcomingScheduledCount: 4,
              scheduledTaughtCount: 4,
              substituteTaughtCount: 0,
              trialTaughtCount: 0,
              completedCountedCount: 4,
              uncompletedExcludedCount: 0,
              postponedExcludedCount: 0,
              extraTaughtCount: 0,
              reconciliationStatus: 'complete',
              reconciliationLabel: 'Đã đủ',
              lastConfirmedAt: null,
            },
          ],
          sessionDetails: [],
        };
      }
      return ktnApi.getTeacherMonthlyAttendanceSummary({ month });
    },
    enabled: (Boolean(user) || isDemoMode) && (user?.role === 'teacher' || isDemoMode),
    staleTime: 30_000,
    retry: false,
  });

  const data = summaryQuery.data;
  const teacherRow = data?.items?.[0] || null;
  const countedCount = teacherRow?.completedCountedCount ?? null;
  const missingCount = teacherRow?.uncompletedExcludedCount ?? 0;

  const sessionDetails = useMemo<KtnTeacherSessionAuditItem[]>(() => {
    const raw = Array.isArray(data?.sessionDetails) ? data.sessionDetails : [];
    return raw
      .filter((d) => d.sessionStatus !== 'upcoming_scheduled')
      .slice()
      .sort(
        (a, b) =>
          String(b.sessionDate || '').localeCompare(String(a.sessionDate || '')) ||
          String(b.startTime || '').localeCompare(String(a.startTime || ''))
      );
  }, [data?.sessionDetails]);

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    for (const d of sessionDetails) {
      if (d.classCode) set.add(d.classCode);
    }
    return Array.from(set).sort();
  }, [sessionDetails]);

  const filteredDetails = useMemo(() => {
    if (selectedClass === 'ALL') return sessionDetails;
    return sessionDetails.filter((d) => d.classCode === selectedClass);
  }, [sessionDetails, selectedClass]);
  const filteredClassCounted = useMemo(
    () =>
      filteredDetails.filter(
        (d) =>
          d.isCountedForPayroll === true ||
          (d.isCountedForPayroll === undefined && d.sessionStatus === 'taught')
      ).length,
    [filteredDetails]
  );

  const payrollPagination = useMemo(
    () => paginateItems(filteredDetails, page, DEFAULT_VISIBLE_PAYROLL_ROWS),
    [filteredDetails, page]
  );
  const displayedDetails = payrollPagination.slice;

  return (
    <>
      <button
        type="button"
        data-testid="teacher-monthly-payroll-pill"
        onClick={() => {
          setPage(1);
          setOpen(true);
        }}
        className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-extrabold transition-colors ${
          missingCount > 0
            ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
            : countedCount !== null
            ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
            : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
        }`}
      >
        <CalendarCheck
          className={`h-3.5 w-3.5 ${
            missingCount > 0 ? 'text-amber-700' : 'text-emerald-700'
          }`}
        />
        <span>
          {(() => {
            const monthText =
              month === initialMonth
                ? tr('Công tháng này', 'Month total')
                : tr(
                    `Công tháng ${formatMonthLabel(month)}`,
                    `Month ${formatMonthLabel(month)}`
                  );
            return countedCount !== null ? `${monthText}: ${countedCount}` : monthText;
          })()}
        </span>
      </button>

      {open && (
        <div
          data-testid="teacher-monthly-payroll-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
          className="fixed inset-0 z-50 flex justify-end bg-black/45"
        >
          <div
            role="dialog"
            aria-modal="true"
            data-testid="teacher-monthly-payroll-drawer"
            className="flex h-full w-full max-w-md flex-col border-l border-stone-200 bg-white shadow-2xl"
          >
            {/* Compact Header */}
            <div className="flex items-center justify-between border-b border-stone-200 bg-stone-50 px-3.5 py-2.5">
              <div className="flex items-baseline gap-2">
                <h2 className="font-display text-sm font-extrabold text-stone-900">
                  {tr('Bảng công của tôi', 'My Monthly Teaching Log')}
                </h2>
                <span className="text-[11px] text-stone-500">
                  {tr('Đồng bộ Quản lý', 'Synced')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-200"
                aria-label={tr('Đóng', 'Close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Compact Controls & Inline KPI Strip */}
            <div className="space-y-2 border-b border-stone-100 px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-0.5 rounded-xl border border-stone-200 bg-stone-50 p-0.5">
                  <button
                    type="button"
                    data-testid="teacher-payroll-prev-month"
                    onClick={() => {
                      setMonth((m) => shiftMonth(m, -1));
                      setSelectedClass('ALL');
                      setPage(1);
                    }}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-stone-600 hover:bg-white"
                    aria-label={tr('Tháng trước', 'Previous month')}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <span className="px-2 text-xs font-extrabold text-stone-900">
                    {tr(`Tháng ${formatMonthLabel(month)}`, formatMonthLabel(month))}
                  </span>
                  <button
                    type="button"
                    data-testid="teacher-payroll-next-month"
                    onClick={() => {
                      setMonth((m) => shiftMonth(m, 1));
                      setSelectedClass('ALL');
                      setPage(1);
                    }}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-stone-600 hover:bg-white"
                    aria-label={tr('Tháng sau', 'Next month')}
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {teacherRow && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                      teacherRow.uncompletedExcludedCount > 0
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-emerald-100 text-emerald-900'
                    }`}
                  >
                    {teacherRow.reconciliationLabel}
                  </span>
                )}
              </div>

              {teacherRow && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                  <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/80 px-2 py-0.5 text-emerald-900">
                    <span className="font-extrabold">{teacherRow.completedCountedCount}</span>
                    <span className="font-semibold text-emerald-800">{tr('Tổng công tháng', 'Month counted')}</span>
                  </span>
                  {(teacherRow.substituteTaughtCount || 0) > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50/80 px-2 py-0.5 text-sky-900">
                      <span className="font-extrabold">{teacherRow.substituteTaughtCount}</span>
                      <span className="font-semibold text-sky-800">{tr('Dạy thay', 'Sub')}</span>
                    </span>
                  )}
                  {(teacherRow.trialTaughtCount || 0) > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50/80 px-2 py-0.5 text-violet-900">
                      <span className="font-extrabold">{teacherRow.trialTaughtCount}</span>
                      <span className="font-semibold text-violet-800">{tr('Dạy thử', 'Trial')}</span>
                    </span>
                  )}
                  {teacherRow.uncompletedExcludedCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50/80 px-2 py-0.5 text-amber-900">
                      <span className="font-extrabold">{teacherRow.uncompletedExcludedCount}</span>
                      <span className="font-semibold text-amber-800">{tr('Chưa chấm', 'Unconfirmed')}</span>
                    </span>
                  )}
                  {(teacherRow.postponedExcludedCount || 0) > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-100 px-2 py-0.5 text-stone-700">
                      <span className="font-extrabold">{teacherRow.postponedExcludedCount}</span>
                      <span className="font-semibold text-stone-600">{tr('Hoãn', 'Postponed')}</span>
                    </span>
                  )}
                  {(teacherRow.nativeTaughtCount || 0) > 0 && (
                    <span className="rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-indigo-800">
                      {tr(`Bản ngữ: ${teacherRow.nativeTaughtCount}`, `Native: ${teacherRow.nativeTaughtCount}`)}
                    </span>
                  )}
                  {(teacherRow.assistantTaughtCount || 0) > 0 && (
                    <span className="rounded-lg border border-teal-200 bg-teal-50 px-2 py-0.5 text-teal-800">
                      {tr(`TG: ${teacherRow.assistantTaughtCount}`, `TA: ${teacherRow.assistantTaughtCount}`)}
                    </span>
                  )}
                  {(teacherRow.pendingApprovalCount || 0) > 0 && (
                    <span className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-900">
                      {tr(`Chờ duyệt: ${teacherRow.pendingApprovalCount}`, `Pending: ${teacherRow.pendingApprovalCount}`)}
                    </span>
                  )}
                  {selectedClass !== 'ALL' && (
                    <span className="rounded-lg border border-red-200 bg-red-50 px-2 py-0.5 text-red-900">
                      {tr(`Lớp ${selectedClass}: ${filteredClassCounted} công`, `${selectedClass}: ${filteredClassCounted}`)}
                    </span>
                  )}
                </div>
              )}

              {classOptions.length > 1 && (
                <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedClass('ALL');
                      setPage(1);
                    }}
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold transition-colors ${
                      selectedClass === 'ALL'
                        ? 'bg-red-800 text-white'
                        : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    {tr('Tất cả', 'All')} ({sessionDetails.length})
                  </button>
                  {classOptions.map((cls) => (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => {
                        setSelectedClass(cls);
                        setPage(1);
                      }}
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold transition-colors ${
                        selectedClass === cls
                          ? 'bg-red-800 text-white'
                          : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                      }`}
                    >
                      {cls}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Compact Session List (Default 10) */}
            <div className="flex-1 overflow-y-auto">
              {summaryQuery.isLoading ? (
                <div className="flex items-center justify-center gap-2 p-8 text-xs text-stone-500">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{tr('Đang tải bảng công...', 'Loading...')}</span>
                </div>
              ) : summaryQuery.isError ? (
                <div className="space-y-2 p-6 text-center text-xs text-rose-700">
                  <p className="font-semibold">
                    {tr(
                      'Không tải được bảng công lúc này. Vui lòng thử lại.',
                      'Could not load attendance summary. Please retry.'
                    )}
                  </p>
                  <button
                    type="button"
                    data-testid="teacher-payroll-retry-btn"
                    onClick={() => void summaryQuery.refetch()}
                    className="inline-flex items-center rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-100"
                  >
                    {tr('Thử lại', 'Retry')}
                  </button>
                </div>
              ) : filteredDetails.length === 0 ? (
                <div className="p-8 text-center text-xs text-stone-500">
                  {tr('Chưa có buổi dạy nào được ghi nhận trong tháng này.', 'No sessions recorded for this month.')}
                </div>
              ) : (
                <>
                  <div className="divide-y divide-stone-100">
                    {displayedDetails.map((det) => {
                      const weekday = getShortWeekdayLabel(det.sessionDate);
                      const isTaught = det.sessionStatus === 'taught';
                      const isPendingApproval = det.sessionStatus === 'pending_approval';
                      const isRejected = det.sessionStatus === 'rejected';
                      const isUnconfirmed = det.sessionStatus === 'uncompleted_excluded';
                      const cleanNote = sanitizeSingleLineNote(det.notes);
                      const timeStr =
                        det.startTime && det.endTime
                          ? `${det.startTime}–${det.endTime}`
                          : det.startTime || '';
                      const subLine = [timeStr, cleanNote].filter(Boolean).join(' · ');

                      return (
                        <div
                          key={det.id}
                          data-testid={`payroll-drawer-row-${det.classCode}-${det.sessionDate}`}
                          className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs hover:bg-stone-50/70"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className="font-bold text-stone-900"
                                title={formatVnDateShort(det.sessionDate)}
                              >
                                {weekday ? `${weekday} ` : ''}
                                {formatCompactDdMm(det.sessionDate)}
                              </span>
                              <span className="font-mono text-[11px] font-bold text-red-800">
                                {det.classCode}
                              </span>
                              {det.sessionNum && det.sessionNum >= 1 && (
                                <span className="text-[11px] font-semibold text-stone-600">
                                  {tr(`B${det.sessionNum}`, `S${det.sessionNum}`)}
                                </span>
                              )}
                              {det.sessionType === 'substitute' && (
                                <span className="rounded bg-sky-100 px-1.5 py-0 text-[10px] font-bold text-sky-800">
                                  {tr('Dạy thay', 'Sub')}
                                </span>
                              )}
                              {det.sessionType === 'trial' && (
                                <span className="rounded bg-violet-100 px-1.5 py-0 text-[10px] font-bold text-violet-800">
                                  {tr('Dạy thử', 'Trial')}
                                </span>
                              )}
                              {det.sessionType === 'native_teacher' && (
                                <span className="rounded bg-indigo-100 px-1.5 py-0 text-[10px] font-bold text-indigo-800">
                                  {tr('Bản ngữ', 'Native')}
                                </span>
                              )}
                              {det.sessionType === 'assistant' && (
                                <span className="rounded bg-teal-100 px-1.5 py-0 text-[10px] font-bold text-teal-800">
                                  {tr('Trợ giảng', 'TA')}
                                </span>
                              )}
                            </div>
                            {subLine && (
                              <p
                                className="truncate text-[10.5px] text-stone-500"
                                title={subLine}
                              >
                                {subLine}
                              </p>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {det.proofImageUrl && (
                              <a
                                href={resolveMediaUrl(det.proofImageUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 rounded border border-stone-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-stone-600 hover:border-red-200 hover:text-red-800"
                                title={tr('Xem ảnh minh chứng', 'View proof photo')}
                              >
                                <span>{tr('Ảnh', 'Proof')}</span>
                                <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            )}
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                                isTaught
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : isPendingApproval
                                  ? 'bg-amber-100 text-amber-900'
                                  : isRejected || isUnconfirmed
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-stone-200 text-stone-700'
                              }`}
                            >
                              {isTaught
                                ? tr('✓ +1 công', '✓ +1')
                                : isPendingApproval
                                ? tr('Chờ duyệt', 'Pending')
                                : isRejected
                                ? tr('Từ chối', 'Rejected')
                                : isUnconfirmed
                                ? tr('Chưa chấm', 'Unconfirmed')
                                : tr('Hoãn', 'Postponed')}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {filteredDetails.length > DEFAULT_VISIBLE_PAYROLL_ROWS && (
                    <div className="border-t border-stone-100 bg-stone-50/70 px-3.5 py-2.5">
                      <CompactPaginationBar
                        page={payrollPagination.safePage}
                        pageSize={DEFAULT_VISIBLE_PAYROLL_ROWS}
                        totalItems={filteredDetails.length}
                        onPageChange={setPage}
                        testIdPrefix="teacher-payroll-pagination"
                        unitVi="buổi"
                        unitEn="sessions"
                        compact
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
