import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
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
  onSelectClass?: (classCode: string) => void;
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
  onSelectClass,
  students: propStudents,
  onClose,
}) => {
  const { tr, lang } = useI18n();
  const navigate = useNavigate();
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialClassCode, propSummary?.classCode]);

  const baseSummary = useMemo(() => {
    if (sortedClasses.length > 0 && selectedClassCode) {
      return (
        sortedClasses.find((c) => c.classCode === selectedClassCode) ||
        propSummary ||
        sortedClasses[0] ||
        null
      );
    }
    return propSummary || sortedClasses[0] || null;
  }, [sortedClasses, selectedClassCode, propSummary]);

  const classDetailQuery = useQuery({
    queryKey: ['parent-meetings-class', baseSummary?.classCode],
    queryFn: async () => {
      if (!baseSummary?.classCode || typeof ktnApi?.getClassParentMeetings !== 'function') {
        return null;
      }
      try {
        return await ktnApi.getClassParentMeetings(baseSummary.classCode);
      } catch {
        return null;
      }
    },
    enabled: Boolean(
      open && baseSummary?.classCode && (!propStudents || sortedClasses.length > 1)
    ),
    staleTime: 30_000,
  });

  const summary = classDetailQuery.data?.summary || baseSummary;
  const students =
    propStudents &&
    (!allClasses || (allClasses.length <= 1 && propSummary?.classCode === summary?.classCode))
      ? propStudents
      : classDetailQuery.data?.students || propStudents;

  const vnTodayStr = getVnNowParts(getServerNowMs()).dateStr;
  const activeDueSession = summary?.activeDueEvent?.milestoneSession ?? null;

  useEffect(() => {
    if (!open || !summary) return;
    const activeEv = summary.activeDueEvent;
    const defaultDate = activeEv?.scheduledDate || summary.suggestedMeetingDate || vnTodayStr;
    setScheduleDateDraft(defaultDate);
    setNotifyClassChat(true);
    setSchedulingSession(activeEv?.milestoneSession ?? summary.nextMilestone ?? null);
  }, [open, summary?.classCode, vnTodayStr, activeDueSession, summary?.scheduledDate]);

  const handleSwitchClass = (code: string) => {
    setSelectedClassCode(code);
    if (onSelectClass) {
      onSelectClass(code);
    }
  };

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
          ? tr('Đã chuyển về hẹn giờ trong tuần', 'Switched to flexible week')
          : tr(
              `Đã lưu ngày họp ${formatVnDateDisplay(vars.scheduledDate)}`,
              `Saved meeting date ${formatVnDateDisplay(vars.scheduledDate)}`
            ),
        description: res.chatNotified
          ? tr(
              'Đã cập nhật thông báo lịch họp trong nhóm lớp cho phụ huynh.',
              'Updated schedule announcement in class chat.'
            )
          : vars.flexibleWeek
            ? tr('Cô chủ động hẹn giờ với phụ huynh và gửi biên bản sau khi họp xong.', 'Flexible within week.')
            : undefined,
        variant: 'success',
      });
    },
    onError: (err) => {
      addToast({
        title: tr('Chưa lưu được lịch họp', 'Unable to save schedule'),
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
        handleSwitchClass(nextDue.classCode);
      }
      addToast({
        title: tr(
          `Đã gửi biên bản họp phụ huynh lớp ${finishedCode} (Buổi ${vars.milestoneSession}). Cảm ơn cô!`,
          `Submitted parent meeting minutes for ${finishedCode}`
        ),
        description: nextDue
          ? tr(
              `Đã chuyển sang lớp cần họp tiếp theo: ${nextDue.classCode}`,
              `Switched to next due class: ${nextDue.classCode}`
            )
          : tr('Biên bản đã được chuyển về Trung tâm.', 'Minutes sent to Center Management.'),
        variant: 'success',
      });
    },
    onError: (err) => {
      addToast({
        title: tr('Chưa gửi được biên bản họp', 'Unable to submit meeting minutes'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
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
  const wkRangeText = formatVnWeekRangeShort(summary.flexibleWeekStart, summary.flexibleWeekEnd);

  return (
    <>
      <div
        data-testid="teacher-pm-modal"
        className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="flex max-h-[90svh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-stone-200 bg-white shadow-2xl sm:rounded-2xl">
          {/* Pinned Header */}
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <CalendarDays className="h-4 w-4 text-stone-600" />
                <h3 className="font-display text-sm font-extrabold leading-[1.4] text-stone-900 sm:text-base">
                  {tr('Họp phụ huynh', 'Parent Meetings')} · {summary.classCode}
                </h3>
                <span
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${statusMeta.badgeClass}`}
                >
                  {statusMeta.label}
                </span>
              </div>
              <p className="mt-0.5 text-xs leading-[1.45] text-stone-500 tabular-nums">
                {tr(
                  `Lớp đang ở Buổi ${summary.currentLesson}${
                    summary.totalLessons ? `/${summary.totalLessons}` : ''
                  }`,
                  `At Session ${summary.currentLesson}${
                    summary.totalLessons ? `/${summary.totalLessons}` : ''
                  }`
                )}
                {summary.className && summary.className !== summary.classCode
                  ? ` · ${summary.className}`
                  : ''}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                data-testid="teacher-pm-open-chat-btn"
                onClick={() => {
                  onClose();
                  navigate(`/chat?room=${encodeURIComponent(`class:${summary.classCode}`)}`);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1 text-xs font-semibold text-stone-800 transition-colors hover:border-stone-500 hover:bg-white sm:min-h-[32px]"
              >
                <MessageSquare className="h-3.5 w-3.5 text-stone-600" />
                <span>{tr('Mở nhóm lớp', 'Class chat')}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label={tr('Đóng', 'Close')}
                className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-700 sm:min-h-[32px] sm:min-w-[32px]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Multi-Class Quick-Switcher Bar (Single Horizontal Rail on Mobile, Wrap on Desktop) */}
          {sortedClasses.length > 1 && (
            <div
              data-testid="teacher-pm-multiclass-bar"
              className="shrink-0 space-y-2 border-b border-stone-200 bg-stone-50/80 px-4 py-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-stone-700 tabular-nums">
                  {dueSortedClasses.length > 0
                    ? tr(
                        `${dueSortedClasses.length} lớp có lịch họp phụ huynh`,
                        `${dueSortedClasses.length} classes due`
                      )
                    : tr(
                        `Danh sách lớp (${sortedClasses.length})`,
                        `Classes (${sortedClasses.length})`
                      )}
                </span>
                {dueSortedClasses.length > 0 && dueSortedClasses.length < sortedClasses.length && (
                  <div className="inline-flex rounded-md border border-stone-200 bg-stone-100 p-0.5 text-xs tabular-nums">
                    <button
                      type="button"
                      onClick={() => setSwitcherFilter('due')}
                      className={`min-h-[30px] rounded px-2.5 py-0.5 font-semibold transition-colors sm:min-h-[26px] ${
                        switcherFilter === 'due'
                          ? 'bg-white text-stone-900 shadow-2xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {tr(`Cần họp (${dueSortedClasses.length})`, `Due (${dueSortedClasses.length})`)}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSwitcherFilter('all')}
                      className={`min-h-[30px] rounded px-2.5 py-0.5 font-semibold transition-colors sm:min-h-[26px] ${
                        switcherFilter === 'all'
                          ? 'bg-white text-stone-900 shadow-2xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {tr(`Tất cả (${sortedClasses.length})`, `All (${sortedClasses.length})`)}
                    </button>
                  </div>
                )}
              </div>

              <div className="flex gap-1.5 overflow-x-auto pb-0.5 sm:max-h-28 sm:flex-wrap sm:overflow-y-auto">
                {(switcherFilter === 'due' && dueSortedClasses.length > 0
                  ? dueSortedClasses
                  : sortedClasses
                ).map((c) => {
                  const isSelected = c.classCode === summary.classCode;
                  const shortFixed = c.scheduledDate
                    ? formatVnDateDisplay(c.scheduledDate).slice(0, 5)
                    : '';
                  const tag =
                    c.statusKey === 'overdue'
                      ? tr('Chờ biên bản', 'Minutes')
                      : c.isMeetingToday
                        ? tr('Hôm nay', 'Today')
                        : shortFixed
                          ? shortFixed
                          : c.statusKey === 'due' && c.activeDueEvent
                            ? tr(`Buổi ${c.activeDueEvent.milestoneSession}`, `S${c.activeDueEvent.milestoneSession}`)
                            : c.statusKey === 'completed_all'
                              ? '✓'
                              : '';
                  const dotColor =
                    c.statusKey === 'overdue' || c.isMeetingToday
                      ? 'bg-red-800'
                      : c.statusKey === 'due'
                        ? 'bg-amber-600'
                        : c.statusKey === 'completed_all'
                          ? 'bg-emerald-600'
                          : 'bg-stone-300';
                  return (
                    <button
                      key={`pm-sw-${c.classCode}`}
                      type="button"
                      data-testid={`teacher-pm-switch-${c.classCode}`}
                      onClick={() => handleSwitchClass(c.classCode)}
                      className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors sm:min-h-[30px] ${
                        isSelected
                          ? 'border-stone-900 bg-stone-900 text-white'
                          : 'border-stone-200 bg-white text-stone-700 hover:border-stone-400 hover:text-stone-900'
                      }`}
                    >
                      {!isSelected && <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />}
                      <span>{c.classCode}</span>
                      {tag && (
                        <span
                          className={`text-[11px] ${
                            isSelected ? 'text-stone-300' : 'text-stone-500'
                          }`}
                        >
                          · {tag}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Scrollable Body */}
          <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 text-xs">
            {summary.isPendingReview && (
              <div className="rounded-xl border border-stone-200 border-l-[3px] border-l-amber-500 bg-stone-50 p-3 leading-[1.45] text-stone-700">
                {tr(
                  'Lớp này đang chờ Quản lý xác nhận lịch họp định kỳ trước khi bật nhắc tự động.',
                  'Waiting for Center Admin to confirm parent-meeting milestones.'
                )}
              </div>
            )}

            {/* Calm Hairline Schedule Box */}
            {!summary.isPendingReview &&
              summary.config.enabled &&
              targetScheduleSession &&
              summary.statusKey !== 'completed_all' && (
                <div
                  data-testid="teacher-pm-schedule-box"
                  className="space-y-2.5 rounded-xl border border-stone-200 bg-stone-50/70 p-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5 font-bold text-stone-900 tabular-nums">
                        <CalendarCheck2 className="h-4 w-4 text-stone-600" />
                        <span>
                          {summary.scheduledDate
                            ? tr(
                                `Đã chọn ngày họp: ${formatVnDateDisplay(summary.scheduledDate)} (Buổi ${targetScheduleSession})`,
                                `Meeting date: ${formatVnDateDisplay(summary.scheduledDate)}`
                              )
                            : tr(
                                `Đang để hẹn giờ trong tuần${wkRangeText ? ` (${wkRangeText})` : ''} · Buổi ${targetScheduleSession}`,
                                `Flexible within week${wkRangeText ? ` (${wkRangeText})` : ''}`
                              )}
                        </span>
                      </div>
                      <p className="text-[11.5px] leading-[1.45] text-stone-500">
                        {summary.scheduledDate
                          ? tr(
                              'Phụ huynh sẽ nhận lời nhắc vào 08:00 sáng ngày họp.',
                              'Parents will receive a morning reminder on the meeting date.'
                            )
                          : tr(
                              'Hệ thống không báo một ngày cố định · Hạn gửi biên bản: hết Chủ nhật.',
                              'No fixed-day alarm sent to parents · Submit minutes by Sunday.'
                            )}
                      </p>
                    </div>

                    {summary.scheduledDate && (
                      <button
                        type="button"
                        disabled={scheduleMutation.isPending}
                        onClick={() =>
                          scheduleMutation.mutate({
                            milestoneSession: targetScheduleSession,
                            flexibleWeek: true,
                            notifyClassChat,
                          })
                        }
                        className="inline-flex min-h-[36px] items-center rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-stone-700 hover:border-stone-500 hover:text-stone-900 sm:min-h-[30px]"
                      >
                        {tr('Chuyển về hẹn trong tuần', 'Switch to flexible week')}
                      </button>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="flex-1">
                      <CalendarDatePicker
                        testId="teacher-pm-schedule-date-picker"
                        ariaLabel={tr('Chọn ngày họp cụ thể', 'Select specific meeting date')}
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
                      className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-800 transition-colors hover:border-stone-500 hover:text-stone-950 disabled:opacity-50 sm:min-h-[36px]"
                    >
                      {scheduleMutation.isPending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CalendarCheck2 className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {summary.scheduledDate
                          ? tr('Đổi sang ngày này', 'Update date')
                          : tr('Chọn ngày họp cụ thể', 'Pick specific date')}
                      </span>
                    </button>
                  </div>

                  <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs text-stone-600 sm:min-h-[28px]">
                    <input
                      type="checkbox"
                      checked={notifyClassChat}
                      onChange={(e) => setNotifyClassChat(e.target.checked)}
                      className="h-4 w-4 rounded accent-red-800"
                    />
                    <span>
                      {tr(
                        'Gửi thông báo vào nhóm lớp khi chọn hoặc thay đổi ngày họp',
                        'Notify class chat when setting or changing date'
                      )}
                    </span>
                  </label>
                </div>
              )}

            {/* Milestone Ledger List */}
            {rows.length === 0 ? (
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-center text-stone-500">
                {tr(
                  'Lớp này chưa cài đặt lịch họp phụ huynh định kỳ.',
                  'No parent-meeting schedule configured for this class.'
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {rows.map(({ sessionNum, event }) => {
                  const isCompleted = event?.status === 'completed';
                  const isDue = event?.status === 'due';
                  const isSkipped = event?.status === 'skipped';
                  const canMarkComplete = !isCompleted && !summary.isPendingReview;
                  const evScheduled = event?.scheduledDate || null;
                  const isEvToday = Boolean(isDue && evScheduled && evScheduled === vnTodayStr);
                  const isEvOverdue = Boolean(
                    isDue &&
                      ((evScheduled && vnTodayStr > evScheduled) ||
                        (!evScheduled && summary.statusKey === 'overdue'))
                  );
                  const md = event?.minutesData || null;

                  const leftBorder = isCompleted
                    ? 'border-l-emerald-700'
                    : isEvOverdue || isEvToday
                      ? 'border-l-red-800'
                      : isDue
                        ? 'border-l-amber-600'
                        : 'border-l-stone-300';

                  return (
                    <div
                      key={sessionNum}
                      data-testid={`teacher-pm-milestone-${sessionNum}`}
                      className={`rounded-xl border border-stone-200 border-l-[3px] bg-white p-3 ${leftBorder}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-stone-100 px-2 py-0.5 text-xs font-extrabold text-stone-900 tabular-nums">
                            {tr(`Buổi ${sessionNum}`, `Session ${sessionNum}`)}
                          </span>
                          {isCompleted ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-800 tabular-nums">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {tr(
                                `Đã hoàn tất (${formatVnDateDisplay(event?.heldDate)})`,
                                `Completed (${formatVnDateDisplay(event?.heldDate)})`
                              )}
                            </span>
                          ) : isEvOverdue ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-red-800 tabular-nums">
                              <Clock className="h-3.5 w-3.5" />
                              {evScheduled
                                ? tr(
                                    `Chờ biên bản (lịch ${formatVnDateDisplay(evScheduled)})`,
                                    `Awaiting minutes (${formatVnDateDisplay(evScheduled)})`
                                  )
                                : tr('Đã qua tuần họp · Chờ biên bản', 'Past week · Awaiting minutes')}
                            </span>
                          ) : isEvToday ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-red-800">
                              <Clock className="h-3.5 w-3.5" />
                              {tr(
                                'Họp hôm nay · Gửi biên bản sau khi họp',
                                'Meeting today · Submit minutes after'
                              )}
                            </span>
                          ) : isDue && evScheduled ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-stone-800 tabular-nums">
                              <CalendarCheck2 className="h-3.5 w-3.5 text-stone-600" />
                              {tr(
                                `Đã hẹn ngày ${formatVnDateDisplay(evScheduled)}`,
                                `Scheduled ${formatVnDateDisplay(evScheduled)}`
                              )}
                            </span>
                          ) : isDue ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-900">
                              <Clock className="h-3.5 w-3.5" />
                              {tr(
                                'Hẹn trong tuần · Gửi biên bản sau khi họp xong',
                                'This week · Submit minutes after meeting'
                              )}
                            </span>
                          ) : isSkipped ? (
                            <span className="text-stone-500">
                              {tr('Đã qua trước khi bật', 'Skipped before activation')}
                            </span>
                          ) : (
                            <span className="text-stone-500">
                              {tr('Sắp đến lịch', 'Upcoming')}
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
                                initialHeldDate:
                                  evScheduled && evScheduled <= vnTodayStr
                                    ? evScheduled
                                    : vnTodayStr,
                                students,
                              })
                            }
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-red-800 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-red-900 sm:min-h-[34px]"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span>{tr('Gửi biên bản', 'Submit minutes')}</span>
                          </button>
                        )}
                      </div>

                      {event && (md || event.proofImageUrl || event.recordingUrl || event.note) && (
                        <div className="mt-2.5 space-y-2 border-t border-stone-100 pt-2.5 text-xs leading-[1.45]">
                          {md && (
                            <div className="space-y-1 rounded-lg border border-stone-200 bg-stone-50/60 p-2.5">
                              {md.totalStudents > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5 font-semibold text-stone-800 tabular-nums">
                                  <Users className="h-3.5 w-3.5 text-emerald-700" />
                                  <span>
                                    {tr(
                                      `Tham gia: ${md.attendedCount}/${md.totalStudents} phụ huynh`,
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
                                  <span className="font-semibold text-stone-900">
                                    {tr('Nội dung trao đổi:', 'Summary:')}{' '}
                                  </span>
                                  {md.classSummary}
                                </p>
                              )}
                              {md.parentFeedback && (
                                <p className="text-stone-700">
                                  <span className="font-semibold text-stone-900">
                                    {tr('Ý kiến phụ huynh:', 'Parent feedback:')}{' '}
                                  </span>
                                  {md.parentFeedback}
                                </p>
                              )}
                            </div>
                          )}

                          {!md && event.note && (
                            <p className="text-stone-600">
                              <span className="font-semibold text-stone-800">
                                {tr('Ghi chú:', 'Note:')}{' '}
                              </span>
                              {event.note}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-2">
                            {event.proofImageUrl && (
                              <button
                                type="button"
                                onClick={() => setLightboxUrl(resolveMediaUrl(event.proofImageUrl))}
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 font-semibold text-stone-800 hover:bg-stone-50"
                              >
                                <ImageIcon className="h-3.5 w-3.5 text-stone-600" />
                                <span>{tr('Xem ảnh buổi họp', 'View photo')}</span>
                              </button>
                            )}
                            {md?.minutesFileUrl && (
                              <a
                                href={resolveMediaUrl(md.minutesFileUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 font-semibold text-stone-800 hover:bg-stone-100"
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
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 font-semibold text-stone-800 hover:bg-stone-100"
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
            alt={tr('Ảnh buổi họp phụ huynh', 'Parent meeting photo')}
            className="max-h-[90svh] max-w-[92vw] rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </>
  );
};
