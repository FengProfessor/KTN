import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarCheck2,
  CalendarHeart,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  Users,
  X,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { useUiStore } from '@/stores/useUiStore';
import { CalendarDatePicker } from '@/components/ui/CalendarDatePicker';
import { getServerNowMs, ktnApi, resolveMediaUrl } from '@/services/api/ktnApiClient';
import { getVnNowParts } from '@/features/teacher/utils/scheduleCalendarUtils';
import {
  formatVnDateDisplay,
  formatVnWeekRangeShort,
  getParentMeetingDetailedStatusMeta,
  type ParentMeetingClassSummary,
  type ParentMeetingEvent,
  type ParentMeetingStudentAttendee,
} from './parentMeetingUtils';
import {
  ParentMeetingProofModal,
  type ParentMeetingProofTarget,
} from './ParentMeetingProofModal';

export interface TeacherParentMeetingsModalProps {
  open: boolean;
  summary: ParentMeetingClassSummary | null;
  allClasses?: ParentMeetingClassSummary[];
  initialClassCode?: string | null;
  students?: ParentMeetingStudentAttendee[];
  onClose: () => void;
}

function rankClassPriority(c: ParentMeetingClassSummary): number {
  if (c.statusKey === 'overdue') return 0;
  if (c.statusKey === 'due' && c.isMeetingToday) return 1;
  if (c.statusKey === 'due' && c.scheduledDate) return 2;
  if (c.statusKey === 'due') return 3;
  if (c.statusKey === 'upcoming') return 4;
  return 5;
}

export const TeacherParentMeetingsModal: React.FC<TeacherParentMeetingsModalProps> = ({
  open,
  summary: propSummary,
  allClasses,
  initialClassCode,
  students: propStudents,
  onClose,
}) => {
  const { tr, lang } = useI18n();
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);
  const [proofTarget, setProofTarget] = useState<ParentMeetingProofTarget | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [scheduleDateDraft, setScheduleDateDraft] = useState('');
  const [notifyClassChat, setNotifyClassChat] = useState(true);
  const [schedulingSession, setSchedulingSession] = useState<number | null>(null);
  const [selectedClassCode, setSelectedClassCode] = useState<string>('');
  const [switcherFilter, setSwitcherFilter] = useState<'due' | 'all'>('due');

  const sortedClasses = useMemo(() => {
    if (!allClasses || allClasses.length === 0) return [];
    return [...allClasses].sort(
      (a, b) => rankClassPriority(a) - rankClassPriority(b) || a.classCode.localeCompare(b.classCode)
    );
  }, [allClasses]);

  const dueSortedClasses = useMemo(
    () => sortedClasses.filter((c) => c.statusKey === 'due' || c.statusKey === 'overdue'),
    [sortedClasses]
  );

  useEffect(() => {
    if (!open) return;
    const target =
      initialClassCode ||
      propSummary?.classCode ||
      dueSortedClasses[0]?.classCode ||
      sortedClasses[0]?.classCode ||
      '';
    setSelectedClassCode(target);
    setSwitcherFilter(dueSortedClasses.length > 0 ? 'due' : 'all');
  }, [open, initialClassCode, propSummary?.classCode]);

  const baseSummary = useMemo(() => {
    if (sortedClasses.length > 0 && selectedClassCode) {
      return sortedClasses.find((c) => c.classCode === selectedClassCode) || propSummary || sortedClasses[0] || null;
    }
    return propSummary || sortedClasses[0] || null;
  }, [sortedClasses, selectedClassCode, propSummary]);

  const classDetailQuery = useQuery({
    queryKey: ['parent-meetings-class', baseSummary?.classCode],
    queryFn: async () => {
      if (!baseSummary?.classCode || typeof ktnApi?.getClassParentMeetings !== 'function') return null;
      try {
        return await ktnApi.getClassParentMeetings(baseSummary.classCode);
      } catch {
        return null;
      }
    },
    enabled: Boolean(open && baseSummary?.classCode && (!propStudents || sortedClasses.length > 1)),
    staleTime: 30_000,
  });

  const summary = classDetailQuery.data?.summary || baseSummary;
  const students =
    propStudents && (!allClasses || allClasses.length <= 1 && propSummary?.classCode === summary?.classCode)
      ? propStudents
      : classDetailQuery.data?.students || propStudents;

  const vnTodayStr = getVnNowParts(getServerNowMs()).dateStr;

  const activeDueSession = summary?.activeDueEvent?.milestoneSession ?? null;

  useEffect(() => {
    if (!open || !summary) return;
    const activeEv = summary.activeDueEvent;
    const defaultDate =
      activeEv?.scheduledDate || summary.suggestedMeetingDate || vnTodayStr;
    setScheduleDateDraft(defaultDate);
    setNotifyClassChat(true);
    setSchedulingSession(activeEv?.milestoneSession ?? summary.nextMilestone ?? null);
  }, [open, summary?.classCode, vnTodayStr, activeDueSession, summary?.scheduledDate]);

  const scheduleMutation = useMutation({
    mutationFn: async (vars: {
      milestoneSession: number;
      scheduledDate?: string | null;
      flexibleWeek?: boolean;
      notifyClassChat?: boolean;
    }) => {
      if (!summary) throw new Error('Missing class summary');
      return ktnApi.scheduleParentMeeting(summary.classCode, vars);
    },
    onSuccess: (res, vars) => {
      if (summary) {
        queryClient.invalidateQueries({ queryKey: ['parent-meetings-class', summary.classCode] });
      }
      queryClient.invalidateQueries({ queryKey: ['parent-meetings-my-classes'] });
      queryClient.invalidateQueries({ queryKey: ['parent-meetings-overview'] });
      addToast({
        title: vars.flexibleWeek
          ? tr('Đã chuyển về chế độ Linh hoạt trong tuần', 'Switched to flexible week mode')
          : tr(
              `Đã chốt ngày họp (${formatVnDateDisplay(vars.scheduledDate)})`,
              `Scheduled parent meeting for ${formatVnDateDisplay(vars.scheduledDate)}`
            ),
        description: vars.flexibleWeek
          ? tr('Cô chủ động họp trong tuần và gửi biên bản trước hết Chủ nhật.', 'Submit minutes by Sunday night.')
          : res.chatNotified
            ? tr('Đã báo ngày họp vào Nhóm chat lớp và nhắc Phụ huynh.', 'Class chat and parents notified.')
            : undefined,
        variant: 'success',
      });
    },
    onError: (err) => {
      addToast({
        title: tr('Không thể lưu ngày hẹn họp', 'Unable to schedule date'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const completeMutation = useMutation({
    mutationFn: async (vars: {
      milestoneSession: number;
      heldDate: string;
      proofImageUrl: string;
      recordingUrl: string;
      note: string;
      requireStructuredMinutes?: boolean;
      minutesData?: Record<string, unknown>;
    }) => {
      if (!summary) throw new Error('Missing class summary');
      return ktnApi.completeParentMeeting(summary.classCode, {
        milestoneSession: vars.milestoneSession,
        heldDate: vars.heldDate,
        proofImageUrl: vars.proofImageUrl,
        recordingUrl: vars.recordingUrl,
        note: vars.note,
        requireStructuredMinutes: vars.requireStructuredMinutes,
        minutesData: vars.minutesData,
        mode: 'complete',
      });
    },
    onSuccess: (_res, vars) => {
      const finishedCode = summary?.classCode || '';
      if (finishedCode) {
        queryClient.invalidateQueries({ queryKey: ['parent-meetings-class', finishedCode] });
      }
      queryClient.invalidateQueries({ queryKey: ['parent-meetings-my-classes'] });
      queryClient.invalidateQueries({ queryKey: ['parent-meetings-overview'] });
      const nextDue = dueSortedClasses.find((c) => c.classCode !== finishedCode);
      if (nextDue) {
        setSelectedClassCode(nextDue.classCode);
      }
      addToast({
        title: tr(
          `Đã gửi biên bản ${finishedCode} · Buổi ${vars.milestoneSession}`,
          `Submitted parent meeting minutes for ${finishedCode}`
        ),
        description: nextDue
          ? tr(`Đã tự chuyển sang lớp cần họp tiếp theo: ${nextDue.classCode}`, `Switched to next due class: ${nextDue.classCode}`)
          : tr('Biên bản đã được chuyển về Quản lý Trung tâm.', 'Minutes sent to Center Management.'),
        variant: 'success',
      });
    },
  });

  const rows = useMemo(() => {
    if (!summary) return [];
    const bySession = new Map<number, ParentMeetingEvent>();
    for (const ev of summary.events || []) {
      bySession.set(ev.milestoneSession, ev);
    }
    const allSessions = new Set<number>([
      ...(summary.plannedMilestones || []),
      ...(summary.events || []).map((e) => e.milestoneSession),
    ]);
    return Array.from(allSessions)
      .sort((a, b) => a - b)
      .map((sessionNum) => ({
        sessionNum,
        event: bySession.get(sessionNum) || null,
      }));
  }, [summary]);

  if (!open || !summary) return null;

  const statusMeta = getParentMeetingDetailedStatusMeta(summary, lang);
  const targetScheduleSession =
    schedulingSession ||
    summary.activeDueEvent?.milestoneSession ||
    summary.exactMilestoneSession ||
    summary.nextMilestone ||
    null;

  return (
    <>
      <div
        data-testid="teacher-pm-modal"
        className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-stone-200 bg-white shadow-2xl sm:rounded-2xl">
          <div className="flex items-start justify-between gap-3 border-b border-stone-100 bg-stone-50/70 px-4 py-3.5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <CalendarHeart className="h-4 w-4 text-red-800" />
                <h3 className="font-display text-sm font-extrabold text-stone-900 sm:text-base">
                  {tr('Lịch & Biên bản họp phụ huynh', 'Parent Meetings & Minutes')} · {summary.classCode}
                </h3>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta.badgeClass}`}
                >
                  {statusMeta.label}
                </span>
              </div>
              <p className="mt-0.5 text-[11.5px] text-stone-600">
                {tr(
                  `Đang ở Buổi ${summary.currentLesson}${
                    summary.totalLessons ? `/${summary.totalLessons}` : ''
                  } · Mặc định linh hoạt trong tuần (hạn hết Chủ nhật), hoặc tùy chọn ghim 1 ngày cố định.`,
                  `At Session ${summary.currentLesson} · Flexible within week by default (due Sunday), or optionally pin 1 fixed day.`
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-stone-400 hover:bg-stone-200/70 hover:text-stone-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {sortedClasses.length > 1 && (
            <div
              data-testid="teacher-pm-multiclass-bar"
              className="border-b border-stone-200 bg-stone-50/90 px-4 py-2.5 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-extrabold text-stone-700">
                  {tr(
                    `Chuyển nhanh giữa các lớp (${dueSortedClasses.length} lớp đến hạn họp)`,
                    `Quick class switcher (${dueSortedClasses.length} due)`
                  )}
                </span>
                {dueSortedClasses.length > 0 && dueSortedClasses.length < sortedClasses.length && (
                  <div className="inline-flex rounded-lg border border-stone-200 bg-white p-0.5 text-[10.5px] font-bold">
                    <button
                      type="button"
                      onClick={() => setSwitcherFilter('due')}
                      className={`rounded-md px-2 py-0.5 transition-colors ${
                        switcherFilter === 'due'
                          ? 'bg-red-800 text-white'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {tr(`Cần họp (${dueSortedClasses.length})`, `Due (${dueSortedClasses.length})`)}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSwitcherFilter('all')}
                      className={`rounded-md px-2 py-0.5 transition-colors ${
                        switcherFilter === 'all'
                          ? 'bg-stone-900 text-white'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {tr(`Tất cả (${sortedClasses.length})`, `All (${sortedClasses.length})`)}
                    </button>
                  </div>
                )}
              </div>
              <div className="flex max-h-24 flex-wrap items-center gap-1.5 overflow-y-auto pr-1">
                {(switcherFilter === 'due' && dueSortedClasses.length > 0 ? dueSortedClasses : sortedClasses).map((c) => {
                  const isSelected = c.classCode === summary.classCode;
                  const shortFixed = c.scheduledDate ? formatVnDateDisplay(c.scheduledDate).slice(0, 5) : '';
                  const tag =
                    c.statusKey === 'overdue'
                      ? tr('Quá hạn', 'Overdue')
                      : c.isMeetingToday
                        ? tr('Hôm nay', 'Today')
                        : shortFixed
                          ? shortFixed
                          : c.statusKey === 'due'
                            ? `B${c.activeDueEvent?.milestoneSession || ''}`
                            : c.statusKey === 'completed_all'
                              ? '✓'
                              : '';
                  return (
                    <button
                      key={`pm-sw-${c.classCode}`}
                      type="button"
                      data-testid={`teacher-pm-switch-${c.classCode}`}
                      onClick={() => setSelectedClassCode(c.classCode)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition-all ${
                        isSelected
                          ? 'border-red-800 bg-red-800 text-white shadow-2xs'
                          : c.statusKey === 'overdue'
                            ? 'border-rose-300 bg-rose-50 text-rose-950 hover:bg-rose-100'
                            : c.statusKey === 'due'
                              ? 'border-amber-300 bg-white text-stone-900 hover:bg-amber-50'
                              : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-100'
                      }`}
                    >
                      <span>{c.classCode}</span>
                      {tag && (
                        <span
                          className={`rounded px-1 text-[9.5px] ${
                            isSelected ? 'bg-white/20 text-white' : 'bg-stone-900/8 text-stone-700'
                          }`}
                        >
                          {tag}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-3 p-4 text-xs">
            {summary.isPendingReview && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-amber-950">
                {tr(
                  'Lớp này đang chờ Quản lý duyệt mốc họp phụ huynh trước khi bật nhắc tự động.',
                  'This class is waiting for Admin to confirm parent-meeting milestones.'
                )}
              </div>
            )}

            {/* Khung lịch họp linh hoạt trong tuần (hoặc tùy chọn chốt 1 ngày cụ thể) */}
            {!summary.isPendingReview &&
              summary.config.enabled &&
              targetScheduleSession &&
              summary.statusKey !== 'completed_all' && (
                <div
                  data-testid="teacher-pm-schedule-box"
                  className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 font-extrabold text-stone-900">
                      <CalendarCheck2 className="h-4 w-4 text-red-800" />
                      <span>
                        {summary.scheduledDate
                          ? tr(
                              `Đang chốt ngày cố định: ${formatVnDateDisplay(summary.scheduledDate)} (B${targetScheduleSession})`,
                              `Fixed date: ${formatVnDateDisplay(summary.scheduledDate)}`
                            )
                          : tr(
                              `Đang để linh hoạt trong tuần ${formatVnWeekRangeShort(summary.flexibleWeekStart, summary.flexibleWeekEnd)} · Mốc B${targetScheduleSession}`,
                              `Flexible week ${formatVnWeekRangeShort(summary.flexibleWeekStart, summary.flexibleWeekEnd)}`
                            )}
                      </span>
                    </div>
                    {summary.scheduledDate ? (
                      <button
                        type="button"
                        disabled={scheduleMutation.isPending}
                        onClick={() =>
                          scheduleMutation.mutate({
                            milestoneSession: targetScheduleSession,
                            flexibleWeek: true,
                            notifyClassChat: false,
                          })
                        }
                        className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-950 hover:bg-amber-100"
                      >
                        {tr('Đổi về linh hoạt cả tuần', 'Switch to flexible week')}
                      </button>
                    ) : (
                      <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-bold text-emerald-900">
                        {tr('Hạn gửi biên bản: hết Chủ nhật', 'Due by Sunday')}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="flex-1">
                      <CalendarDatePicker
                        testId="teacher-pm-schedule-date-picker"
                        ariaLabel={tr('Tùy chọn chốt 1 ngày cụ thể', 'Optional fixed date')}
                        value={scheduleDateDraft}
                        onChange={(v) => setScheduleDateDraft(v)}
                      />
                    </div>
                    <button
                      type="button"
                      data-testid="teacher-pm-save-schedule-btn"
                      disabled={
                        scheduleMutation.isPending ||
                        !scheduleDateDraft ||
                        scheduleDateDraft < vnTodayStr
                      }
                      onClick={() =>
                        scheduleMutation.mutate({
                          milestoneSession: targetScheduleSession,
                          scheduledDate: scheduleDateDraft,
                          notifyClassChat,
                        })
                      }
                      className="inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-stone-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-stone-800 disabled:opacity-50"
                    >
                      {scheduleMutation.isPending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CalendarCheck2 className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {summary.scheduledDate
                          ? tr('Đổi ngày cố định', 'Update fixed day')
                          : tr('Hoặc chốt 1 ngày cụ thể', 'Or lock 1 fixed day')}
                      </span>
                    </button>
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-stone-700">
                    <input
                      type="checkbox"
                      checked={notifyClassChat}
                      onChange={(e) => setNotifyClassChat(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-red-800"
                    />
                    <span>
                      {tr(
                        'Báo ngày họp vào Nhóm chat lớp khi chốt ngày cố định',
                        'Announce fixed date in Class Chat'
                      )}
                    </span>
                  </label>
                </div>
              )}

            {rows.length === 0 ? (
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-center text-stone-600">
                {tr(
                  'Lớp này chưa cài đặt mốc buổi họp phụ huynh.',
                  'No parent-meeting milestones configured for this class.'
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                {rows.map(({ sessionNum, event }) => {
                  const isCompleted = event?.status === 'completed';
                  const isDue = event?.status === 'due';
                  const isSkipped = event?.status === 'skipped';
                  const canMarkComplete = !isCompleted && !summary.isPendingReview;
                  const evScheduled = event?.scheduledDate || null;
                  const isEvToday = Boolean(isDue && evScheduled && evScheduled === vnTodayStr);
                  const isEvOverdue = Boolean(isDue && evScheduled && vnTodayStr > evScheduled);
                  const md = event?.minutesData || null;

                  return (
                    <div
                      key={sessionNum}
                      data-testid={`teacher-pm-milestone-${sessionNum}`}
                      className={`rounded-xl border p-3 ${
                        isEvOverdue
                          ? 'border-rose-300 bg-rose-50/50'
                          : isDue
                            ? 'border-orange-300 bg-orange-50/40'
                            : isCompleted
                              ? 'border-emerald-200 bg-emerald-50/30'
                              : 'border-stone-200 bg-white'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg bg-stone-900 px-2 py-0.5 text-[11px] font-extrabold text-white">
                            {tr(`Buổi ${sessionNum}`, `Session ${sessionNum}`)}
                          </span>
                          {isCompleted ? (
                            <span className="inline-flex items-center gap-1 font-bold text-emerald-800">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {tr(
                                `Đã gửi biên bản (${formatVnDateDisplay(event?.heldDate)})`,
                                `Minutes sent (${formatVnDateDisplay(event?.heldDate)})`
                              )}
                            </span>
                          ) : isEvOverdue ? (
                            <span className="inline-flex items-center gap-1 font-bold text-rose-800">
                              <Clock className="h-3.5 w-3.5" />
                              {tr(
                                `Quá hạn biên bản (hẹn ${formatVnDateDisplay(evScheduled)})`,
                                `Overdue minutes (${formatVnDateDisplay(evScheduled)})`
                              )}
                            </span>
                          ) : isEvToday ? (
                            <span className="inline-flex items-center gap-1 font-bold text-red-800">
                              <Clock className="h-3.5 w-3.5" />
                              {tr(
                                'Họp PH hôm nay — Gửi biên bản trong ngày',
                                'Meeting today — Submit minutes today'
                              )}
                            </span>
                          ) : isDue && evScheduled ? (
                            <span className="inline-flex items-center gap-1 font-bold text-sky-900">
                              <CalendarCheck2 className="h-3.5 w-3.5" />
                              {tr(
                                `Đã hẹn ngày ${formatVnDateDisplay(evScheduled)}`,
                                `Scheduled ${formatVnDateDisplay(evScheduled)}`
                              )}
                            </span>
                          ) : isDue ? (
                            <span className="inline-flex items-center gap-1 font-bold text-amber-900">
                              <Clock className="h-3.5 w-3.5" />
                              {tr('Đến kỳ họp — Linh hoạt trong tuần · Hạn hết Chủ nhật', 'Due — Flexible within week · Due Sunday')}
                            </span>
                          ) : isSkipped ? (
                            <span className="font-medium text-stone-500">
                              {tr('Đã qua trước khi bật', 'Skipped before activation')}
                            </span>
                          ) : (
                            <span className="font-medium text-stone-600">
                              {tr('Chưa đến hạn', 'Upcoming')}
                            </span>
                          )}
                        </div>

                        {canMarkComplete && (
                          <button
                            type="button"
                            data-testid={`teacher-pm-complete-btn-${sessionNum}`}
                            onClick={() =>
                              setProofTarget({
                                classCode: summary.classCode,
                                className: summary.className,
                                milestoneSession: sessionNum,
                                initialHeldDate: evScheduled && evScheduled <= vnTodayStr ? evScheduled : vnTodayStr,
                                students,
                              })
                            }
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-red-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-900"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span>{tr('Gửi biên bản họp', 'Submit minutes')}</span>
                          </button>
                        )}
                      </div>

                      {event && (md || event.proofImageUrl || event.recordingUrl || event.note) && (
                        <div className="mt-2.5 space-y-2 border-t border-stone-200/70 pt-2 text-[11px]">
                          {md && (
                            <div className="space-y-1 rounded-lg border border-stone-200/80 bg-white p-2.5">
                              {md.totalStudents > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5 font-bold text-stone-800">
                                  <Users className="h-3.5 w-3.5 text-emerald-700" />
                                  <span>
                                    {tr(
                                      `Tham dự: ${md.attendedCount}/${md.totalStudents} phụ huynh`,
                                      `Attended: ${md.attendedCount}/${md.totalStudents} parents`
                                    )}
                                  </span>
                                  {md.absentStudentNames.length > 0 && (
                                    <span className="font-normal text-stone-500">
                                      ({tr('Vắng:', 'Absent:')} {md.absentStudentNames.join(', ')})
                                    </span>
                                  )}
                                </div>
                              )}
                              {md.classSummary && (
                                <p className="text-stone-700">
                                  <span className="font-bold text-stone-900">
                                    {tr('Tình hình lớp:', 'Class summary:')}{' '}
                                  </span>
                                  {md.classSummary}
                                </p>
                              )}
                              {md.parentFeedback && (
                                <p className="text-stone-700">
                                  <span className="font-bold text-stone-900">
                                    {tr('Ý kiến PH:', 'Parent feedback:')}{' '}
                                  </span>
                                  {md.parentFeedback}
                                </p>
                              )}
                            </div>
                          )}

                          {!md && event.note && (
                            <p className="text-stone-600">
                              <span className="font-semibold text-stone-700">
                                {tr('Biên bản / Ghi chú:', 'Minutes:')}{' '}
                              </span>
                              {event.note}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-2">
                            {event.proofImageUrl && (
                              <button
                                type="button"
                                onClick={() => setLightboxUrl(resolveMediaUrl(event.proofImageUrl))}
                                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 font-bold text-stone-800 hover:bg-stone-50"
                              >
                                <ImageIcon className="h-3.5 w-3.5 text-red-800" />
                                <span>{tr('Xem ảnh buổi họp', 'View photo')}</span>
                              </button>
                            )}
                            {md?.minutesFileUrl && (
                              <a
                                href={resolveMediaUrl(md.minutesFileUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-bold text-amber-950 hover:bg-amber-100"
                              >
                                <Paperclip className="h-3.5 w-3.5" />
                                <span>{md.minutesFileName || tr('Tệp biên bản', 'Minutes file')}</span>
                              </a>
                            )}
                            {event.recordingUrl && (
                              <a
                                href={event.recordingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 font-bold text-sky-900 hover:bg-sky-100"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                <span>{tr('Video buổi họp', 'Meeting video')}</span>
                              </a>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <ParentMeetingProofModal
        open={Boolean(proofTarget)}
        target={proofTarget}
        role="teacher"
        mode="complete"
        onClose={() => setProofTarget(null)}
        onSubmit={async (res) => {
          if (!proofTarget) return;
          await completeMutation.mutateAsync({
            milestoneSession: proofTarget.milestoneSession,
            heldDate: res.heldDate,
            proofImageUrl: res.proofImageUrl,
            recordingUrl: res.recordingUrl,
            note: res.note,
            requireStructuredMinutes: res.requireStructuredMinutes,
            minutesData: res.minutesData as Record<string, unknown>,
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
    </>
  );
};
