import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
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
  students?: ParentMeetingStudentAttendee[];
  onClose: () => void;
}

export const TeacherParentMeetingsModal: React.FC<TeacherParentMeetingsModalProps> = ({
  open,
  summary,
  students,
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
  }, [open, summary, vnTodayStr, activeDueSession]);

  const scheduleMutation = useMutation({
    mutationFn: async (vars: {
      milestoneSession: number;
      scheduledDate: string;
      notifyClassChat: boolean;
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
        title: tr(
          `Đã chốt ngày họp phụ huynh (${formatVnDateDisplay(vars.scheduledDate)})`,
          `Scheduled parent meeting for ${formatVnDateDisplay(vars.scheduledDate)}`
        ),
        description: res.chatNotified
          ? tr(
              'Đã báo ngày họp vào Nhóm chat lớp và nhắc Phụ huynh.',
              'Class chat and parents have been notified.'
            )
          : tr(
              'Hệ thống sẽ tự nhắc sáng ngày họp và nhắc gửi biên bản cuối ngày.',
              'Morning and end-of-day reminders are active.'
            ),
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
      if (summary) {
        queryClient.invalidateQueries({ queryKey: ['parent-meetings-class', summary.classCode] });
      }
      queryClient.invalidateQueries({ queryKey: ['parent-meetings-my-classes'] });
      queryClient.invalidateQueries({ queryKey: ['parent-meetings-overview'] });
      addToast({
        title: tr(
          `Đã gửi biên bản họp phụ huynh Buổi ${vars.milestoneSession}`,
          `Submitted parent meeting minutes for Session ${vars.milestoneSession}`
        ),
        description: tr(
          'Biên bản đã được chuyển về Quản lý Trung tâm.',
          'Minutes have been sent to Center Management.'
        ),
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
              <p className="mt-1 text-xs text-stone-600">
                {tr(
                  `Lớp đang ở Buổi ${summary.currentLesson}${
                    summary.totalLessons ? `/${summary.totalLessons}` : ''
                  }. Cô tự thống nhất giờ cụ thể qua buổi học/nhóm lớp, chốt Ngày họp bên dưới và gửi biên bản ngay trong ngày họp.`,
                  `Class is at Session ${summary.currentLesson}. Coordinate exact time in class chat, lock the meeting date below, and submit minutes on that day.`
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

          <div className="space-y-3 p-4 text-xs">
            {summary.isPendingReview && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-amber-950">
                {tr(
                  'Lớp này đang chờ Quản lý duyệt mốc họp phụ huynh trước khi bật nhắc tự động.',
                  'This class is waiting for Admin to confirm parent-meeting milestones.'
                )}
              </div>
            )}

            {/* Khung chốt Ngày họp trong ngày (khi lớp đang có mốc đến hạn hoặc sắp tới) */}
            {!summary.isPendingReview &&
              summary.config.enabled &&
              targetScheduleSession &&
              summary.statusKey !== 'completed_all' && (
                <div
                  data-testid="teacher-pm-schedule-box"
                  className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 font-extrabold text-stone-900">
                      <CalendarCheck2 className="h-4 w-4 text-red-800" />
                      <span>
                        {tr(
                          `Chốt ngày họp trong ngày · Mốc Buổi ${targetScheduleSession}`,
                          `Set meeting day · Session ${targetScheduleSession}`
                        )}
                      </span>
                    </div>
                    {summary.scheduledDate && (
                      <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-red-900 border border-amber-300">
                        {tr(
                          `Đang hẹn: ${formatVnDateDisplay(summary.scheduledDate)}`,
                          `Scheduled: ${formatVnDateDisplay(summary.scheduledDate)}`
                        )}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="flex-1">
                      <CalendarDatePicker
                        testId="teacher-pm-schedule-date-picker"
                        ariaLabel={tr('Chọn ngày họp phụ huynh', 'Select parent meeting date')}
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
                      className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-stone-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-stone-800 disabled:opacity-50"
                    >
                      {scheduleMutation.isPending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CalendarCheck2 className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {summary.scheduledDate
                          ? tr('Cập nhật ngày họp', 'Update date')
                          : tr('Chốt ngày họp', 'Confirm date')}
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
                        'Đồng thời gửi thông báo ngày họp này vào Nhóm chat lớp & Phụ huynh',
                        'Also post meeting date announcement to Class Chat & Parents'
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
                            <span className="inline-flex items-center gap-1 font-bold text-orange-800">
                              <Clock className="h-3.5 w-3.5" />
                              {tr('Đến kỳ họp — Chờ chốt ngày & gửi biên bản', 'Due — Set date & submit minutes')}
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
