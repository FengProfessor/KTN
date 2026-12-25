import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CalendarPlus,
  CheckCircle2,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Search,
  Sparkles,
  UserCheck,
  Video,
  X,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { getServerNowMs, ktnApi, resolveMediaUrl } from '@/services/api/ktnApiClient';
import { useUiStore } from '@/stores/useUiStore';
import { formatYmdToDdMmYyyy, getHoChiMinhCalendarDateString, sanitizeMeetingUrl } from '@/lib/utils';
import { CompactPaginationBar, paginateItems } from '@/components/ui/CompactPaginationBar';
import { SearchableTeacherCombobox } from '@/features/classrooms/components/SearchableTeacherCombobox';
import type { KtnTeacherRecord, KtnTeachingAssignment } from '@/types/ktn.types';

const PLACEHOLDER_TEACHER_RE = /^(\s*(test|demo)\d*\b|e2e\.)/i;
export const DEFAULT_VISIBLE_PENDING_SUBS = 3;
export const DEFAULT_VISIBLE_ASSIGNMENT_HISTORY_ROWS = 10;

function normalizeAssignmentSearchText(val: string): string {
  return (val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function addCalendarDaysToYmd(baseYmd: string, offsetDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((baseYmd || '').trim());
  if (!m) return baseYmd;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + offsetDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function getHoChiMinhHhMm(epochMs: number): string {
  const vn = new Date(epochMs + 7 * 3600_000);
  return `${String(vn.getUTCHours()).padStart(2, '0')}:${String(vn.getUTCMinutes()).padStart(2, '0')}`;
}

function isAssignmentSessionEnded(
  sessionDate?: string | null,
  endTime?: string | null,
  todayYmd?: string,
  currentHm?: string
): boolean {
  const d = String(sessionDate || '').trim().slice(0, 10);
  if (!d || !todayYmd) return false;
  if (d < todayYmd) return true;
  const hm = String(endTime || '').trim();
  if (d === todayYmd && currentHm && /^\d{2}:\d{2}$/.test(hm)) {
    return hm <= currentHm;
  }
  return false;
}

export interface TeacherAssignmentsPanelProps {
  isDemoMode?: boolean;
}

export const TeacherAssignmentsPanel: React.FC<TeacherAssignmentsPanelProps> = ({
  isDemoMode = false,
}) => {
  const { tr } = useI18n();
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);
  const [nowTickMs, setNowTickMs] = useState<number>(() => getServerNowMs());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowTickMs(getServerNowMs());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const todayStr = useMemo(
    () => getHoChiMinhCalendarDateString(nowTickMs),
    [nowTickMs]
  );
  const currentVnHm = useMemo(() => getHoChiMinhHhMm(nowTickMs), [nowTickMs]);

  const [selectedSubTeacherById, setSelectedSubTeacherById] = useState<
    Record<string, string>
  >({});
  const [historyFilter, setHistoryFilter] = useState<
    'all' | 'substitute' | 'trial' | 'overdue' | 'cancelled'
  >('all');
  const [historySearch, setHistorySearch] = useState<string>('');
  const [pendingPage, setPendingPage] = useState<number>(1);
  const [historyPage, setHistoryPage] = useState<number>(1);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string>('');

  // Trial session form states
  const [trialTeacherEmail, setTrialTeacherEmail] = useState<string>('');
  const [trialStudentName, setTrialStudentName] = useState<string>('');
  const [trialLevelNote, setTrialLevelNote] = useState<string>('');
  const [trialDate, setTrialDate] = useState<string>(todayStr);
  const [trialStartTime, setTrialStartTime] = useState<string>('19:30');
  const [trialEndTime, setTrialEndTime] = useState<string>('20:15');
  const [trialMeetingUrl, setTrialMeetingUrl] = useState<string>('');
  const [trialError, setTrialError] = useState<string>('');

  const assignmentsQuery = useQuery<{
    ok: boolean;
    items: KtnTeachingAssignment[];
    pendingSubstituteCount: number;
  }>({
    queryKey: ['ktn-admin-teaching-assignments', isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getAdminTeachingAssignments !== 'function') {
        return { ok: true, items: [], pendingSubstituteCount: 0 };
      }
      return ktnApi.getAdminTeachingAssignments();
    },
    staleTime: 20_000,
    retry: false,
  });

  const teachersQuery = useQuery<KtnTeacherRecord[]>({
    queryKey: ['ktn-teachers', 'for-assignments', isDemoMode],
    queryFn: async () => {
      if (isDemoMode || typeof ktnApi?.getTeachers !== 'function') {
        return [];
      }
      return ktnApi.getTeachers();
    },
    staleTime: 60_000,
    retry: false,
  });

  const activeTeachers = useMemo(() => {
    const raw = Array.isArray(teachersQuery.data) ? teachersQuery.data : [];
    return raw
      .filter((t) => t.active !== false && Boolean(t.email))
      .slice()
      .sort((a, b) => {
        const aIsTest = PLACEHOLDER_TEACHER_RE.test(a.name || '') || PLACEHOLDER_TEACHER_RE.test(a.email || '');
        const bIsTest = PLACEHOLDER_TEACHER_RE.test(b.name || '') || PLACEHOLDER_TEACHER_RE.test(b.email || '');
        if (aIsTest !== bIsTest) return aIsTest ? 1 : -1;
        return (a.name || a.email || '').localeCompare(b.name || b.email || '', 'vi');
      });
  }, [teachersQuery.data]);

  const invalidateAllAssignmentViews = () => {
    void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teaching-assignments'] });
    void queryClient.invalidateQueries({ queryKey: ['ktn-teacher-teaching-assignments'] });
    void queryClient.invalidateQueries({ queryKey: ['ktn-admin-teacher-attendance-summary'] });
  };

  const assignSubMutation = useMutation({
    mutationFn: (vars: { assignmentId: string; teacherEmail: string }) =>
      ktnApi.assignSubstituteTeacher(vars),
    onSuccess: (res, vars) => {
      setSelectedSubTeacherById((prev) => {
        const next = { ...prev };
        delete next[vars.assignmentId];
        return next;
      });
      invalidateAllAssignmentViews();
      const teacherDisplay = res.assignment?.assignedTeacherName || res.assignment?.assignedTeacherEmail || '';
      addToast({
        title: tr(
          `Đã phân công ${teacherDisplay} dạy thay`,
          `Assigned ${teacherDisplay} as substitute`
        ),
        description: tr(
          'Buổi học đã hiển thị lên lịch dạy của giáo viên nhận thay.',
          'The session now appears on the substitute teacher’s schedule.'
        ),
        variant: 'success',
      });
    },
    onError: (err) => {
      addToast({
        title: tr('Chưa phân công được dạy thay', 'Could not assign substitute'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const createTrialMutation = useMutation({
    mutationFn: (vars: {
      teacherEmail: string;
      trialStudentName: string;
      trialLevelNote?: string;
      sessionDate: string;
      startTime: string;
      endTime?: string;
      meetingUrl?: string;
    }) => ktnApi.createTrialAssignment(vars),
    onSuccess: (res) => {
      setTrialStudentName('');
      setTrialLevelNote('');
      setTrialMeetingUrl('');
      setTrialError('');
      invalidateAllAssignmentViews();
      const teacherDisplay = res.assignment?.assignedTeacherName || tr('giáo viên', 'teacher');
      addToast({
        title: tr(
          `Đã giao lịch dạy thử cho ${teacherDisplay}`,
          `Assigned trial class to ${teacherDisplay}`
        ),
        description: tr(
          'Buổi dạy thử đã xuất hiện trên lịch của cô giáo.',
          'The trial session now appears on the teacher’s schedule.'
        ),
        variant: 'success',
      });
    },
    onError: (err) => {
      setTrialError(
        err instanceof Error && err.message
          ? err.message
          : tr(
              'Không thể tạo lịch dạy thử. Vui lòng kiểm tra lại thông tin.',
              'Could not create trial session. Please double-check the details.'
            )
      );
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (assignmentId: string) =>
      ktnApi.cancelTeachingAssignment({ assignmentId }),
    onSuccess: (_res, cancelledId) => {
      setConfirmCancelId(null);
      setSelectedSubTeacherById((prev) => {
        if (!(cancelledId in prev)) return prev;
        const next = { ...prev };
        delete next[cancelledId];
        return next;
      });
      invalidateAllAssignmentViews();
      addToast({ title: tr('Đã hủy phân công buổi dạy', 'Cancelled teaching assignment'), variant: 'success' });
    },
    onError: (err) => {
      addToast({
        title: tr('Chưa hủy được phân công', 'Could not cancel assignment'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const allItems = assignmentsQuery.data?.items || [];
  const pendingSubs = useMemo(() => {
    return allItems
      .filter((it) => it.assignmentType === 'substitute' && it.status === 'pending_assign')
      .slice()
      .sort((a, b) => {
        const aPast = Boolean(a.sessionDate && a.sessionDate < todayStr);
        const bPast = Boolean(b.sessionDate && b.sessionDate < todayStr);
        if (aPast !== bPast) return aPast ? 1 : -1;
        if (!aPast) {
          return (
            (a.sessionDate || '').localeCompare(b.sessionDate || '') ||
            (a.startTime || '').localeCompare(b.startTime || '')
          );
        }
        return (
          (b.sessionDate || '').localeCompare(a.sessionDate || '') ||
          (b.startTime || '').localeCompare(a.startTime || '')
        );
      });
  }, [allItems, todayStr]);

  const pastPendingSubCount = useMemo(
    () => pendingSubs.filter((it) => Boolean(it.sessionDate && it.sessionDate < todayStr)).length,
    [pendingSubs, todayStr]
  );

  const pendingPagination = useMemo(
    () => paginateItems(pendingSubs, pendingPage, DEFAULT_VISIBLE_PENDING_SUBS),
    [pendingSubs, pendingPage]
  );
  const visiblePendingSubs = pendingPagination.slice;

  const baseHistoryItems = useMemo(() => {
    return allItems
      .filter(
        (it) =>
          (it.assignmentType === 'substitute' || it.assignmentType === 'trial') &&
          it.status !== 'pending_assign'
      )
      .slice()
      .sort(
        (a, b) =>
          (b.sessionDate || '').localeCompare(a.sessionDate || '') ||
          (b.startTime || '').localeCompare(a.startTime || '')
      );
  }, [allItems]);

  const historyCounts = useMemo(() => {
    let active = 0;
    let substitute = 0;
    let trial = 0;
    let overdue = 0;
    let cancelled = 0;
    for (const it of baseHistoryItems) {
      if (it.status === 'cancelled') {
        cancelled += 1;
        continue;
      }
      active += 1;
      if (it.assignmentType === 'substitute') substitute += 1;
      if (it.assignmentType === 'trial') trial += 1;
      if (
        it.status !== 'completed' &&
        isAssignmentSessionEnded(it.sessionDate, it.endTime, todayStr, currentVnHm)
      ) {
        overdue += 1;
      }
    }
    return { active, substitute, trial, overdue, cancelled };
  }, [baseHistoryItems, todayStr, currentVnHm]);

  const historyItems = useMemo(() => {
    const normQuery = normalizeAssignmentSearchText(historySearch);
    return baseHistoryItems.filter((it) => {
      const isCancelled = it.status === 'cancelled';
      const isOverdue =
        !isCancelled &&
        it.status !== 'completed' &&
        isAssignmentSessionEnded(it.sessionDate, it.endTime, todayStr, currentVnHm);

      if (historyFilter === 'cancelled') {
        if (!isCancelled) return false;
      } else {
        if (isCancelled) return false;
        if (historyFilter === 'substitute' && it.assignmentType !== 'substitute') return false;
        if (historyFilter === 'trial' && it.assignmentType !== 'trial') return false;
        if (historyFilter === 'overdue' && !isOverdue) return false;
      }

      if (normQuery) {
        const hay = normalizeAssignmentSearchText(
          [
            it.classCode,
            it.className,
            it.sessionNum ? `B${it.sessionNum} Buoi ${it.sessionNum}` : '',
            it.trialStudentName,
            it.trialLevelNote,
            it.assignedTeacherName,
            it.assignedTeacherEmail,
            it.originalTeacherName,
            it.originalTeacherEmail,
            it.sessionDate,
            formatYmdToDdMmYyyy(it.sessionDate),
          ]
            .filter(Boolean)
            .join(' ')
        );
        if (!hay.includes(normQuery)) return false;
      }
      return true;
    });
  }, [baseHistoryItems, historyFilter, historySearch, todayStr, currentVnHm]);

  const historyPagination = useMemo(
    () =>
      paginateItems(
        historyItems,
        historyPage,
        DEFAULT_VISIBLE_ASSIGNMENT_HISTORY_ROWS
      ),
    [historyItems, historyPage]
  );
  const visibleHistoryItems = historyPagination.slice;

  const handleTrialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTrialError('');
    if (!trialTeacherEmail) {
      setTrialError(tr('Vui lòng chọn giáo viên phụ trách buổi dạy thử.', 'Please select a teacher for the trial class.'));
      return;
    }
    if (!trialStudentName.trim()) {
      setTrialError(tr('Vui lòng nhập tên học viên học thử.', 'Please enter the trial student name.'));
      return;
    }
    if (!trialDate || !trialStartTime) {
      setTrialError(tr('Vui lòng chọn ngày dạy và giờ bắt đầu.', 'Please choose the date and start time.'));
      return;
    }
    if (trialMeetingUrl.trim() && !/^https?:\/\//i.test(trialMeetingUrl.trim())) {
      setTrialError(tr('Link phòng học cần bắt đầu bằng https://', 'Class meeting link must start with https://'));
      return;
    }

    const toMinutes = (hhmm: string): number => {
      const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
      if (!m) return NaN;
      const hh = Number(m[1]);
      const mm = Number(m[2]);
      if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return NaN;
      return hh * 60 + mm;
    };
    const startMin = toMinutes(trialStartTime);
    const computedEndTime = trialEndTime.trim()
      ? trialEndTime.trim()
      : Number.isFinite(startMin)
        ? `${String(Math.floor(((startMin + 60) % 1440) / 60)).padStart(2, '0')}:${String((startMin + 60) % 60).padStart(2, '0')}`
        : '';
    const endMin = toMinutes(computedEndTime);
    if (!Number.isFinite(startMin) || !Number.isFinite(endMin) || endMin <= startMin) {
      setTrialError(tr('Giờ kết thúc phải sau giờ bắt đầu.', 'End time must be after start time.'));
      return;
    }

    createTrialMutation.mutate({
      teacherEmail: trialTeacherEmail,
      trialStudentName: trialStudentName.trim(),
      trialLevelNote: trialLevelNote.trim() || undefined,
      sessionDate: trialDate,
      startTime: trialStartTime,
      endTime: computedEndTime,
      meetingUrl: trialMeetingUrl.trim() || undefined,
    });
  };

  return (
    <div data-testid="teacher-assignments-panel" className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Pending Substitute Requests Queue */}
        <section
          data-testid="assignments-pending-sub-section"
          className="lg:col-span-7 rounded-xl border border-stone-200 bg-white p-3.5 sm:p-4 shadow-2xs space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex flex-wrap items-center gap-2 font-display text-sm sm:text-base font-extrabold text-stone-900">
              <UserCheck className="h-4 w-4 text-sky-700" />
              <span>{tr('Yêu cầu dạy thay chờ phân công', 'Pending Substitute Requests')}</span>
              {pendingSubs.length > 0 && (
                <span
                  data-testid="assignments-pending-sub-count"
                  className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#991B1B] px-1.5 text-[11px] font-extrabold text-white"
                >
                  {pendingSubs.length}
                </span>
              )}
              {pastPendingSubCount > 0 && (
                <span
                  data-testid="assignments-pending-past-count"
                  className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10.5px] font-bold text-amber-900"
                >
                  {tr(`${pastPendingSubCount} quá ngày`, `${pastPendingSubCount} past date`)}
                </span>
              )}
            </h3>
            {assignmentsQuery.isFetching && (
              <Loader2 className="h-4 w-4 animate-spin text-stone-400" />
            )}
          </div>

          {pendingSubs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50/70 p-5 text-center text-xs text-stone-500">
              {tr('Hiện chưa có yêu cầu xin dạy thay nào đang chờ điều phối.', 'No substitute teacher requests waiting right now.')}
            </div>
          ) : (
            <div className="space-y-2">
              {visiblePendingSubs.map((item) => {
                const candidateTeachers = activeTeachers.filter(
                  (t) =>
                    t.email.trim().toLowerCase() !==
                    item.originalTeacherEmail.trim().toLowerCase()
                );
                const chosenEmail = selectedSubTeacherById[item.id] || '';
                const isPastPending = Boolean(item.sessionDate && item.sessionDate < todayStr);
                return (
                  <div
                    key={item.id}
                    data-testid={`pending-sub-card-${item.id}`}
                    className={`relative focus-within:z-30 rounded-xl border p-2.5 space-y-2 ${
                      isPastPending
                        ? 'border-amber-200 bg-amber-50/40'
                        : 'border-sky-200 bg-sky-50/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-sky-700 px-2 py-0.5 text-[11px] font-extrabold text-white">
                            {item.classCode}
                          </span>
                          {item.sessionNum && (
                            <span className="text-xs font-bold text-stone-800">
                              {tr('Buổi', 'Session')} {item.sessionNum}
                            </span>
                          )}
                          <span className="text-xs font-semibold text-stone-700">
                            · {formatYmdToDdMmYyyy(item.sessionDate)} ({item.startTime}–{item.endTime})
                          </span>
                          {isPastPending && (
                            <span
                              data-testid={`pending-sub-past-badge-${item.id}`}
                              className="inline-flex items-center rounded-full border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-950"
                            >
                              {tr('Quá ngày', 'Past date')}
                            </span>
                          )}
                        </div>
                        <div
                          className="mt-1 truncate text-xs text-stone-700"
                          title={
                            item.requestReason
                              ? `${item.originalTeacherName || item.originalTeacherEmail} — ${item.requestReason}`
                              : item.originalTeacherName || item.originalTeacherEmail
                          }
                        >
                          <span>{tr('Cô báo bận:', 'Requested by:')} </span>
                          <strong className="font-bold text-stone-900">
                            {item.originalTeacherName || item.originalTeacherEmail}
                          </strong>
                          {item.requestReason && (
                            <span className="ml-1.5 font-medium text-amber-900">
                              · {tr('Lý do:', 'Reason:')} “{item.requestReason}”
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid={`cancel-assign-btn-${item.id}`}
                        disabled={cancelMutation.isPending}
                        onClick={() => cancelMutation.mutate(item.id)}
                        className="shrink-0 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-bold text-stone-600 hover:bg-stone-100 hover:text-rose-700"
                      >
                        {tr('Hủy', 'Cancel')}
                      </button>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <div className="min-w-0 flex-1">
                        <SearchableTeacherCombobox
                          testId={`assign-sub-combobox-${item.id}`}
                          selectTestId={`assign-sub-select-${item.id}`}
                          ariaLabel={tr('Chọn giáo viên dạy thay', 'Select substitute teacher')}
                          value={chosenEmail}
                          onChange={(val) =>
                            setSelectedSubTeacherById((prev) => ({
                              ...prev,
                              [item.id]: val,
                            }))
                          }
                          teachers={candidateTeachers}
                          allowUnassigned={false}
                          showSelectedCode
                          showSearchIcon
                          placeholder={tr(
                            'Gõ tên hoặc mã giáo viên nhận dạy thay...',
                            'Type name or ID for substitute teacher...'
                          )}
                        />
                      </div>
                      <button
                        type="button"
                        data-testid={`assign-sub-btn-${item.id}`}
                        disabled={!chosenEmail || assignSubMutation.isPending}
                        onClick={() =>
                          assignSubMutation.mutate({
                            assignmentId: item.id,
                            teacherEmail: chosenEmail,
                          })
                        }
                        className="inline-flex min-h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#991B1B] px-3 py-1.5 text-xs font-extrabold text-white hover:bg-red-900 disabled:opacity-50"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        <span>{tr('Phân công ngay', 'Assign Now')}</span>
                      </button>
                    </div>
                  </div>
                );
              })}

              <CompactPaginationBar
                page={pendingPagination.safePage}
                pageSize={DEFAULT_VISIBLE_PENDING_SUBS}
                totalItems={pendingSubs.length}
                onPageChange={setPendingPage}
                testIdPrefix="assignments-pending-pagination"
                unitVi="yêu cầu"
                unitEn="requests"
                compact
                className="border-t border-stone-100 pt-2"
              />
            </div>
          )}
        </section>

        {/* Create Trial Teaching Session Card */}
        <section
          data-testid="assignments-trial-form-section"
          className="lg:col-span-5 rounded-xl border border-stone-200 bg-white p-3.5 sm:p-4 shadow-2xs space-y-3"
        >
          <h3 className="flex items-center gap-2 font-display text-sm sm:text-base font-extrabold text-stone-900">
            <Sparkles className="h-4 w-4 text-violet-700" />
            <span>{tr('Tạo lịch dạy thử cho giáo viên', 'Schedule a Trial Class')}</span>
          </h3>

          <form onSubmit={handleTrialSubmit} className="space-y-3">
            <div className="relative z-20">
              <label
                htmlFor="trial-teacher-combobox-input"
                className="mb-1 block text-xs font-bold text-stone-700"
              >
                {tr('Giáo viên dạy thử', 'Trial Teacher')} <span className="text-rose-600">*</span>
              </label>
              <SearchableTeacherCombobox
                testId="trial-teacher-combobox"
                selectTestId="trial-teacher-select"
                inputId="trial-teacher-combobox-input"
                ariaLabel={tr('Giáo viên dạy thử', 'Trial Teacher')}
                value={trialTeacherEmail}
                onChange={(val) => {
                  setTrialTeacherEmail(val);
                  if (val && trialError) setTrialError('');
                }}
                teachers={activeTeachers}
                allowUnassigned={false}
                showSelectedCode
                showSearchIcon
                placeholder={tr(
                  'Gõ tên hoặc mã giáo viên dạy thử...',
                  'Type name or ID for trial teacher...'
                )}
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="trial-student-input"
                  className="mb-1 block text-xs font-bold text-stone-700"
                >
                  {tr('Tên học viên học thử', 'Trial Student Name')} <span className="text-rose-600">*</span>
                </label>
                <input
                  id="trial-student-input"
                  data-testid="trial-student-input"
                  type="text"
                  value={trialStudentName}
                  onChange={(e) => setTrialStudentName(e.target.value)}
                  placeholder={tr('Ví dụ: Bé Minh Anh (8 tuổi)', 'e.g. Minh Anh (8 yrs)')}
                  className="w-full rounded-lg border border-stone-300 px-2.5 py-2 text-xs text-stone-900 focus:border-[#991B1B] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="trial-level-input"
                  className="mb-1 block text-xs font-bold text-stone-700"
                >
                  {tr('Trình độ / Ghi chú', 'Level / Notes')}
                </label>
                <input
                  id="trial-level-input"
                  data-testid="trial-level-input"
                  type="text"
                  value={trialLevelNote}
                  onChange={(e) => setTrialLevelNote(e.target.value)}
                  placeholder={tr('Ví dụ: Chưa biết gì · HSK1', 'e.g. Beginner · HSK1')}
                  className="w-full rounded-lg border border-stone-300 px-2.5 py-2 text-xs text-stone-900 focus:border-[#991B1B] focus:outline-none"
                />
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  {[
                    tr('Chưa biết gì', 'Beginner'),
                    'HSK1',
                    'YCT1',
                    tr('Người đi làm', 'Working Adult'),
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTrialLevelNote(preset)}
                      className={`rounded-full border px-2 py-0.5 text-[10.5px] font-semibold transition-colors ${
                        trialLevelNote === preset
                          ? 'border-[#991B1B] bg-[#991B1B] text-white'
                          : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-red-300 hover:bg-red-50'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-3 sm:col-span-1">
                  <div className="mb-1 flex items-center justify-between gap-1">
                    <label
                      htmlFor="trial-date-input"
                      className="block text-xs font-bold text-stone-700"
                    >
                      {tr('Ngày dạy', 'Date')} <span className="text-rose-600">*</span>
                    </label>
                    <div className="flex items-center gap-1">
                      {([0, 1] as const).map((offsetDays) => {
                        const ymd = addCalendarDaysToYmd(todayStr, offsetDays);
                        const lbl = offsetDays === 0 ? tr('Hôm nay', 'Today') : tr('Ngày mai', 'Tomorrow');
                        return (
                          <button
                            key={offsetDays}
                            type="button"
                            onClick={() => setTrialDate(ymd)}
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold transition-colors ${
                              trialDate === ymd
                                ? 'border-[#991B1B] bg-[#991B1B] text-white'
                                : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100'
                            }`}
                          >
                            {lbl}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <input
                    id="trial-date-input"
                    data-testid="trial-date-input"
                    type="date"
                    value={trialDate}
                    onChange={(e) => setTrialDate(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-2 py-2 text-xs text-stone-900"
                  />
                </div>
                <div className="col-span-1">
                  <label
                    htmlFor="trial-start-input"
                    className="mb-1 block text-xs font-bold text-stone-700"
                  >
                    {tr('Bắt đầu', 'Start')}
                  </label>
                  <input
                    id="trial-start-input"
                    data-testid="trial-start-input"
                    type="time"
                    value={trialStartTime}
                    onChange={(e) => setTrialStartTime(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-2 py-2 text-xs text-stone-900"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label
                    htmlFor="trial-end-input"
                    className="mb-1 block text-xs font-bold text-stone-700"
                  >
                    {tr('Kết thúc', 'End')}
                  </label>
                  <input
                    id="trial-end-input"
                    data-testid="trial-end-input"
                    type="time"
                    value={trialEndTime}
                    onChange={(e) => setTrialEndTime(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-2 py-2 text-xs text-stone-900"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[10.5px] font-semibold text-stone-500">
                  {tr('Chọn nhanh ca:', 'Quick slot:')}
                </span>
                {['19:00', '19:30', '20:00', '20:30'].map((slot) => {
                  const addMinutes = (hm: string, mins: number) => {
                    const [hh, mm] = hm.split(':').map((n) => Number(n) || 0);
                    const total = (hh * 60 + mm + mins) % (24 * 60);
                    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
                  };
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => {
                        setTrialStartTime(slot);
                        setTrialEndTime(addMinutes(slot, 45));
                      }}
                      className={`rounded-md border px-2 py-0.5 text-[10.5px] font-bold transition-colors ${
                        trialStartTime === slot
                          ? 'border-[#991B1B] bg-[#991B1B] text-white'
                          : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-red-300 hover:bg-red-50'
                      }`}
                    >
                      {slot}
                    </button>
                  );
                })}
                <span className="mx-0.5 text-stone-300">·</span>
                {([45, 60] as const).map((dur) => {
                  const computeEnd = (hm: string, mins: number) => {
                    const [hh, mm] = (hm || '19:30').split(':').map((n) => Number(n) || 0);
                    const total = (hh * 60 + mm + mins) % (24 * 60);
                    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
                  };
                  const expectedEnd = computeEnd(trialStartTime, dur);
                  return (
                    <button
                      key={dur}
                      type="button"
                      onClick={() => setTrialEndTime(expectedEnd)}
                      className={`rounded-md border px-2 py-0.5 text-[10.5px] font-semibold transition-colors ${
                        trialEndTime === expectedEnd
                          ? 'border-amber-500 bg-amber-50 text-amber-950'
                          : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                      }`}
                    >
                      {tr(`${dur} phút`, `${dur}m`)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="trial-meeting-input"
                className="mb-1 block text-xs font-bold text-stone-700"
              >
                {tr('Link phòng học (nếu có sẵn)', 'Class Meeting Link (optional)')}
              </label>
              <input
                id="trial-meeting-input"
                data-testid="trial-meeting-input"
                type="text"
                inputMode="url"
                value={trialMeetingUrl}
                onChange={(e) => setTrialMeetingUrl(e.target.value)}
                placeholder="https://meet.google.com/..."
                className="w-full rounded-lg border border-stone-300 px-2.5 py-2 text-xs text-stone-900"
              />
            </div>

            {trialError && (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700">
                {trialError}
              </p>
            )}

            <button
              type="submit"
              data-testid="trial-submit-btn"
              disabled={createTrialMutation.isPending}
              className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-violet-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-violet-800 disabled:opacity-60"
            >
              {createTrialMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CalendarPlus className="h-4 w-4" />
              )}
              <span>{tr('Giao lịch dạy thử', 'Assign Trial Class')}</span>
            </button>
          </form>
        </section>
      </div>

      {/* Recent Dispatched / Completed Assignments */}
      <section
        data-testid="assignments-history-section"
        className="rounded-xl border border-stone-200 bg-white p-3.5 sm:p-4 shadow-2xs space-y-2.5"
      >
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-sm sm:text-base font-extrabold text-stone-900">
              {tr('Lịch sử phân công dạy thay & dạy thử', 'Substitute & Trial Assignment History')}
            </h3>
            {baseHistoryItems.length > 0 && (
              <span className="rounded-full border border-stone-200 bg-stone-50 px-2 py-0.5 text-[11px] font-bold text-stone-600">
                {tr(
                  `${DEFAULT_VISIBLE_ASSIGNMENT_HISTORY_ROWS} buổi / trang`,
                  `${DEFAULT_VISIBLE_ASSIGNMENT_HISTORY_ROWS} / page`
                )}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative min-w-[190px] flex-1 sm:flex-initial">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                data-testid="assignments-history-search-input"
                value={historySearch}
                onChange={(e) => {
                  setHistorySearch(e.target.value);
                  setHistoryPage(1);
                }}
                placeholder={tr('Tìm lớp, giáo viên, học viên...', 'Search class, teacher, student...')}
                className="w-full rounded-lg border border-stone-200 bg-stone-50 py-1 pl-7 pr-6 text-xs text-stone-800 placeholder:text-stone-400 focus:border-[#991B1B] focus:bg-white focus:outline-none"
              />
              {historySearch && (
                <button
                  type="button"
                  onClick={() => {
                    setHistorySearch('');
                    setHistoryPage(1);
                  }}
                  aria-label={tr('Xóa tìm kiếm', 'Clear search')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-stone-400 hover:text-stone-700"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            {(
              [
                {
                  id: 'all',
                  label: tr(`Tất cả (${historyCounts.active})`, `All (${historyCounts.active})`),
                },
                {
                  id: 'substitute',
                  label: tr(`Dạy thay (${historyCounts.substitute})`, `Substitute (${historyCounts.substitute})`),
                },
                {
                  id: 'trial',
                  label: tr(`Dạy thử (${historyCounts.trial})`, `Trial (${historyCounts.trial})`),
                },
                ...(historyCounts.overdue > 0 || historyFilter === 'overdue'
                  ? [
                      {
                        id: 'overdue' as const,
                        label: tr(
                          `Chưa nộp công (${historyCounts.overdue})`,
                          `Missing proof (${historyCounts.overdue})`
                        ),
                      },
                    ]
                  : []),
                ...(historyCounts.cancelled > 0 || historyFilter === 'cancelled'
                  ? [
                      {
                        id: 'cancelled' as const,
                        label: tr(
                          `Đã hủy (${historyCounts.cancelled})`,
                          `Cancelled (${historyCounts.cancelled})`
                        ),
                      },
                    ]
                  : []),
              ] as const
            ).map((f) => {
              const isActive = historyFilter === f.id;
              const isOverdueChip = f.id === 'overdue';
              return (
                <button
                  key={f.id}
                  type="button"
                  data-testid={`assignments-history-filter-${f.id}`}
                  onClick={() => {
                    setHistoryFilter(f.id);
                    setHistoryPage(1);
                  }}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                    isActive
                      ? 'bg-[#991B1B] text-white'
                      : isOverdueChip
                        ? 'border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100'
                        : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        {historyItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-5 text-center text-xs text-stone-500">
            {baseHistoryItems.length === 0
              ? tr(
                  'Chưa có lịch phân công dạy thay hoặc dạy thử nào được giao.',
                  'No substitute or trial assignments yet.'
                )
              : tr(
                  'Không có buổi phân công nào khớp bộ lọc hiện tại.',
                  'No assignments match the current filter.'
                )}
          </div>
        ) : (
          <div className="space-y-2">
            {/* Mobile Cards (<768px) */}
            <div data-testid="assignments-history-mobile-list" className="space-y-2 md:hidden">
              {visibleHistoryItems.map((it) => {
                const isSub = it.assignmentType === 'substitute';
                const isPastDay = Boolean(it.sessionDate && it.sessionDate < todayStr);
                const isOverdueProof =
                  it.status !== 'completed' &&
                  it.status !== 'cancelled' &&
                  isAssignmentSessionEnded(it.sessionDate, it.endTime, todayStr, currentVnHm);
                const needsCancelConfirm =
                  it.status === 'assigned' && Boolean(it.sessionDate && it.sessionDate <= todayStr);
                const subTitle =
                  isSub && it.originalTeacherName
                    ? `${tr('Thay:', 'Covering:')} ${it.originalTeacherName}`
                    : !isSub && it.trialLevelNote
                      ? it.trialLevelNote
                      : '';
                return (
                  <div
                    key={it.id}
                    data-testid={`assignment-history-card-${it.id}`}
                    className={`rounded-xl border p-2.5 text-xs space-y-1.5 ${
                      isOverdueProof
                        ? 'border-rose-200 bg-rose-50/40'
                        : 'border-stone-200 bg-stone-50/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-1.5">
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isSub ? 'bg-sky-100 text-sky-900' : 'bg-violet-100 text-violet-900'
                          }`}
                        >
                          {isSub ? tr('Dạy thay', 'Substitute') : tr('Dạy thử', 'Trial')}
                        </span>
                        <span className="truncate font-bold text-stone-900">
                          {isSub ? it.classCode : it.trialStudentName || it.classCode}
                        </span>
                        {isSub && it.sessionNum && (
                          <span className="shrink-0 rounded bg-stone-200/80 px-1.5 py-0.5 text-[10px] font-bold text-stone-700">
                            B{it.sessionNum}
                          </span>
                        )}
                      </div>
                      {it.status === 'completed' ? (
                        <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                          <CheckCircle2 className="h-3 w-3" /> {tr('Đã dạy xong', 'Completed')}
                        </span>
                      ) : it.status === 'cancelled' ? (
                        <span className="shrink-0 rounded-full bg-stone-200 px-2 py-0.5 text-[10px] font-bold text-stone-600">
                          {tr('Đã hủy', 'Cancelled')}
                        </span>
                      ) : it.status === 'rejected' ? (
                        <span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                          {tr('Đã từ chối', 'Rejected')}
                        </span>
                      ) : isOverdueProof ? (
                        <span className="shrink-0 inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                          <AlertCircle className="h-3 w-3" />
                          {isPastDay
                            ? tr('Quá ngày · Chưa nộp công', 'Overdue · Missing proof')
                            : tr('Đã qua giờ · Chờ nộp công', 'Ended · Missing proof')}
                        </span>
                      ) : (
                        <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                          <Clock className="h-3 w-3" /> {tr('Chờ dạy', 'Upcoming')}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-stone-600">
                      <span className="truncate">
                        <strong className="text-stone-800">{formatYmdToDdMmYyyy(it.sessionDate)}</strong>{' '}
                        ({it.startTime}–{it.endTime}) ·{' '}
                        <strong className="text-stone-800">
                          {it.assignedTeacherName || it.assignedTeacherEmail || '—'}
                        </strong>
                        {subTitle ? ` · ${subTitle}` : ''}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                      <div className="flex items-center gap-1.5">
                        {it.proofImageUrl && (
                          <button
                            type="button"
                            onClick={() => setLightboxUrl(resolveMediaUrl(it.proofImageUrl))}
                            className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-1 text-[11px] font-bold text-stone-800"
                          >
                            <ImageIcon className="h-3 w-3 text-[#991B1B]" />
                            <span>{tr('Xem ảnh', 'View photo')}</span>
                          </button>
                        )}
                        {(() => {
                          const safeRecUrl = it.recordingUrl ? sanitizeMeetingUrl(it.recordingUrl) : '';
                          return safeRecUrl ? (
                            <a
                              href={safeRecUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-bold text-[#991B1B]"
                            >
                              <span>{tr('Xem lại', 'Recording')}</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : null;
                        })()}
                      </div>
                      {(it.status === 'assigned' || it.status === 'pending_assign') && (
                        confirmCancelId === it.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={cancelMutation.isPending}
                              onClick={() => cancelMutation.mutate(it.id)}
                              className="rounded-md bg-rose-700 px-2 py-1 text-[11px] font-bold text-white"
                            >
                              {tr('Xác nhận hủy', 'Confirm cancel')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(null)}
                              className="rounded-md border border-stone-200 bg-white px-2 py-1 text-[11px] font-bold text-stone-600"
                            >
                              {tr('Giữ', 'Keep')}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={cancelMutation.isPending}
                            onClick={() => {
                              if (needsCancelConfirm) setConfirmCancelId(it.id);
                              else cancelMutation.mutate(it.id);
                            }}
                            className="rounded-md px-2 py-1 text-[11px] font-bold text-stone-500 hover:bg-stone-100 hover:text-rose-700"
                          >
                            {tr('Hủy', 'Cancel')}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (>=768px) */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-stone-200 text-[11px] text-stone-500">
                    <th className="pb-1.5 pr-2 font-bold">{tr('Ngày / Giờ', 'Date / Time')}</th>
                    <th className="pb-1.5 pr-2 font-bold">{tr('Loại & Lớp / Học viên', 'Type & Class / Student')}</th>
                    <th className="pb-1.5 pr-2 font-bold">{tr('Giáo viên phụ trách', 'Assigned Teacher')}</th>
                    <th className="pb-1.5 pr-2 font-bold">{tr('Trạng thái', 'Status')}</th>
                    <th className="pb-1.5 pr-2 font-bold">{tr('Minh chứng', 'Proof')}</th>
                    <th className="pb-1.5 text-right font-bold">{tr('Thao tác', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {visibleHistoryItems.map((it) => {
                    const isSub = it.assignmentType === 'substitute';
                    const isPastDay = Boolean(it.sessionDate && it.sessionDate < todayStr);
                    const isOverdueProof =
                      it.status !== 'completed' &&
                      it.status !== 'cancelled' &&
                      isAssignmentSessionEnded(it.sessionDate, it.endTime, todayStr, currentVnHm);
                    const needsCancelConfirm =
                      it.status === 'assigned' && Boolean(it.sessionDate && it.sessionDate <= todayStr);
                    const subTitle =
                      isSub && it.originalTeacherName
                        ? `${tr('Thay:', 'Covering:')} ${it.originalTeacherName}`
                        : !isSub && it.trialLevelNote
                          ? it.trialLevelNote
                          : '';
                    return (
                      <tr
                        key={it.id}
                        data-testid={`assignment-history-row-${it.id}`}
                        className={isOverdueProof ? 'bg-rose-50/35' : 'hover:bg-stone-50/70'}
                      >
                        <td className="whitespace-nowrap py-1.5 pr-2">
                          <span className="font-bold text-stone-900">
                            {formatYmdToDdMmYyyy(it.sessionDate)}
                          </span>
                          <span className="ml-1.5 text-[11px] text-stone-500">
                            {it.startTime}–{it.endTime}
                          </span>
                        </td>
                        <td className="max-w-[310px] py-1.5 pr-2">
                          <div className="flex items-center gap-1.5 truncate" title={subTitle || undefined}>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                isSub
                                  ? 'bg-sky-100 text-sky-900'
                                  : 'bg-violet-100 text-violet-900'
                              }`}
                            >
                              {isSub ? tr('Dạy thay', 'Substitute') : tr('Dạy thử', 'Trial')}
                            </span>
                            <span className="shrink-0 font-bold text-stone-900">
                              {isSub ? it.classCode : it.trialStudentName || it.classCode}
                            </span>
                            {isSub && it.sessionNum && (
                              <span className="shrink-0 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-stone-700">
                                B{it.sessionNum}
                              </span>
                            )}
                            {subTitle && (
                              <span className="truncate text-[11px] text-stone-500">
                                · {subTitle}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="whitespace-nowrap py-1.5 pr-2">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-stone-900">
                              {it.assignedTeacherName || it.assignedTeacherEmail || '—'}
                            </span>
                            {(() => {
                              const safeMeetingUrl = it.meetingUrl ? sanitizeMeetingUrl(it.meetingUrl) : '';
                              return safeMeetingUrl ? (
                                <a
                                  href={safeMeetingUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-0.5 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10.5px] font-bold text-emerald-800 hover:bg-emerald-100"
                                >
                                  <Video className="h-3 w-3" /> {tr('Link phòng', 'Room link')}
                                </a>
                              ) : null;
                            })()}
                          </div>
                        </td>
                        <td className="whitespace-nowrap py-1.5 pr-2">
                          {it.status === 'completed' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10.5px] font-bold text-emerald-900">
                              <CheckCircle2 className="h-3 w-3" /> {tr('Đã dạy xong', 'Completed')}
                            </span>
                          ) : it.status === 'cancelled' ? (
                            <span className="inline-flex items-center rounded-full bg-stone-200 px-2 py-0.5 text-[10.5px] font-bold text-stone-600">
                              {tr('Đã hủy', 'Cancelled')}
                            </span>
                          ) : it.status === 'rejected' ? (
                            <span className="inline-flex items-center rounded-full bg-rose-100 px-2 py-0.5 text-[10.5px] font-bold text-rose-800">
                              {tr('Đã từ chối', 'Rejected')}
                            </span>
                          ) : isOverdueProof ? (
                            <span
                              data-testid={`assignment-overdue-badge-${it.id}`}
                              className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10.5px] font-bold text-rose-800"
                            >
                              <AlertCircle className="h-3 w-3" />{' '}
                              {isPastDay
                                ? tr('Quá ngày · Chưa nộp công', 'Overdue · Missing proof')
                                : tr('Đã qua giờ · Chờ nộp công', 'Ended · Missing proof')}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-bold text-amber-900">
                              <Clock className="h-3 w-3" /> {tr('Đã giao · Chờ dạy', 'Assigned · Upcoming')}
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap py-1.5 pr-2">
                          <div className="flex items-center gap-1.5">
                            {it.proofImageUrl ? (
                              <button
                                type="button"
                                onClick={() => setLightboxUrl(resolveMediaUrl(it.proofImageUrl))}
                                className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-stone-50 px-2 py-0.5 text-[11px] font-bold text-stone-800 hover:bg-stone-100"
                              >
                                <ImageIcon className="h-3 w-3 text-[#991B1B]" />
                                <span>{tr('Xem ảnh', 'View photo')}</span>
                              </button>
                            ) : (
                              <span className="text-stone-400">—</span>
                            )}
                            {(() => {
                              const safeRecUrl = it.recordingUrl ? sanitizeMeetingUrl(it.recordingUrl) : '';
                              return safeRecUrl ? (
                                <a
                                  href={safeRecUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-bold text-[#991B1B] hover:bg-red-100"
                                >
                                  <span>{tr('Xem lại', 'Recording')}</span>
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              ) : null;
                            })()}
                          </div>
                        </td>
                        <td className="whitespace-nowrap py-1.5 text-right">
                          {(it.status === 'assigned' || it.status === 'pending_assign') && (
                            confirmCancelId === it.id ? (
                              <div className="inline-flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  data-testid={`confirm-cancel-history-btn-${it.id}`}
                                  disabled={cancelMutation.isPending}
                                  onClick={() => cancelMutation.mutate(it.id)}
                                  className="rounded-md bg-rose-700 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-rose-800"
                                >
                                  {tr('Xác nhận hủy', 'Confirm')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmCancelId(null)}
                                  className="rounded-md border border-stone-200 bg-white px-1.5 py-0.5 text-[11px] font-bold text-stone-600 hover:bg-stone-50"
                                >
                                  {tr('Giữ', 'Keep')}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                data-testid={`cancel-history-btn-${it.id}`}
                                disabled={cancelMutation.isPending}
                                onClick={() => {
                                  if (needsCancelConfirm) setConfirmCancelId(it.id);
                                  else cancelMutation.mutate(it.id);
                                }}
                                className="rounded-md px-2 py-0.5 text-[11px] font-bold text-stone-500 hover:bg-stone-100 hover:text-rose-700"
                              >
                                {tr('Hủy', 'Cancel')}
                              </button>
                            )
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <CompactPaginationBar
              page={historyPagination.safePage}
              pageSize={DEFAULT_VISIBLE_ASSIGNMENT_HISTORY_ROWS}
              totalItems={historyItems.length}
              onPageChange={setHistoryPage}
              testIdPrefix="assignments-history-pagination"
              unitVi="buổi"
              unitEn="sessions"
              className="border-t border-stone-100 pt-2.5"
            />
          </div>
        )}
      </section>

      {lightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={tr('Xem ảnh minh chứng buổi dạy', 'View lesson proof photo')}
          onClick={() => setLightboxUrl('')}
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/75 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-2xl w-full rounded-2xl bg-white p-3 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setLightboxUrl('')}
              aria-label={tr('Đóng ảnh', 'Close photo')}
              className="absolute right-3 top-3 rounded-full bg-white/90 p-1.5 text-stone-700 shadow hover:bg-stone-100"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={lightboxUrl}
              alt={tr('Ảnh minh chứng buổi học', 'Lesson proof photo')}
              className="max-h-[75vh] w-full rounded-xl object-contain bg-stone-100"
            />
          </div>
        </div>
      )}
    </div>
  );
};
